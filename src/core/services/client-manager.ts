import { Logger } from 'kv-logger';
import _ from 'lodash';
import { Op, Transaction } from 'sequelize';
import { Deployments } from '../../models/deployments';
import {
    DeploymentsVersions,
    DeploymentsVersionsInterface,
} from '../../models/deployments_versions';
import { LogReportDeploy } from '../../models/log_report_deploy';
import { LogReportDownload } from '../../models/log_report_download';
import { Packages } from '../../models/packages';
import { PackagesDiff } from '../../models/packages_diff';
import { PackagesMetrics } from '../../models/packages_metrics';
import { AppError, NotFound } from '../app-error';
import { config } from '../config';
import {
    DEPLOYMENT_BINARY,
    DEPLOYMENT_FAILED,
    DEPLOYMENT_SUCCEEDED,
    RELEASE_METHOD_RESTORE,
} from '../const';
import { parseVersion, getBlobDownloadUrl } from '../utils/common';
import { redisClient, sequelize } from '../utils/connections';

const UPDATE_CHECK = 'UPDATE_CHECK';
const CHOSEN_MAN = 'CHOSEN_MAN';
const EXPIRED = 600;

interface UpdateCheckInfo {
    packageId: number;
    downloadURL: string;
    downloadUrl: string;
    description: string;
    isAvailable: boolean;
    isDisabled: boolean;
    isMandatory: boolean;
    appVersion: string;
    targetBinaryRange: string;
    packageHash: string;
    label: string;
    packageSize: number;
    updateAppVersion: boolean;
    shouldRunBinaryVersion: boolean;
    rollout: number;
}

interface DeployReport {
    deploymentKey: string;
    clientUniqueId: string;
    label: string;
    previousLabel: string;
    previousDeploymentKey: string;
    status: number;
}

class ClientManager {
    private getUpdateCheckCacheKey(deploymentKey, appVersion, label, packageHash) {
        return [UPDATE_CHECK, deploymentKey, appVersion, label, packageHash].join(':');
    }

    clearUpdateCheckCache(deploymentKey, appVersion, label, packageHash, logger: Logger) {
        logger.info('clear cache Deployments key', {
            key: deploymentKey,
        });
        const redisCacheKey = this.getUpdateCheckCacheKey(
            deploymentKey,
            appVersion,
            label,
            packageHash,
        );
        return redisClient.keys(redisCacheKey).then((data) => {
            if (_.isArray(data)) {
                return Promise.all(
                    data.map((key) => {
                        return redisClient.del(key);
                    }),
                );
            }
            return null;
        });
    }

    async updateCheckFromCache(
        deploymentKey: string,
        appVersion: string,
        label: string,
        packageHash: string,
        _clientUniqueId: string,
        logger: Logger,
    ) {
        if (_.isEmpty(deploymentKey) || _.isEmpty(appVersion)) {
            throw new AppError('please input deploymentKey and appVersion');
        }
        const dep = await Deployments.findOne({ where: { deployment_key: deploymentKey } });
        if (!dep) throw new AppError('Not found deployment, check deployment key is right.');
        const version = parseVersion(appVersion);
        // 沿用已有范围匹配顺序。先读当前发布号，避免旧包或旧恢复指令被缓存再次下发。
        const target = await DeploymentsVersions.findOne({
            where: {
                deployment_id: dep.id,
                min_version: { [Op.lte]: version },
                max_version: { [Op.gt]: version },
            },
            order: [
                ['created_at', 'DESC NULLS LAST'],
                ['id', 'DESC'],
            ],
        });
        const query = () => this.updateCheck(target, deploymentKey, appVersion, label, packageHash);
        if (
            !target ||
            !config.common.updateCheckCache ||
            config.common.fullPackageKeys.has(deploymentKey)
        ) {
            return query();
        }
        const prefix = this.getUpdateCheckCacheKey(deploymentKey, appVersion, label, packageHash);
        const key = `${prefix}:${target.current_package_id}`;
        const data = await redisClient.get(key);
        if (data) {
            try {
                return JSON.parse(data) as UpdateCheckInfo;
            } catch {
                logger.debug('Discarding invalid update check cache entry');
            }
        }
        const result = await query();
        await redisClient.setEx(key, EXPIRED, JSON.stringify(result));
        return result;
    }

    private getChosenManCacheKey(packageId, rollout, clientUniqueId) {
        return [CHOSEN_MAN, packageId, rollout, clientUniqueId].join(':');
    }

    private random(rollout) {
        const r = Math.ceil(Math.random() * 10000);
        if (r < rollout * 100) {
            return Promise.resolve(true);
        }
        return Promise.resolve(false);
    }

    chosenMan(packageId, rollout, clientUniqueId: string) {
        if (rollout >= 100) {
            return Promise.resolve(true);
        }
        const rolloutClientUniqueIdCache = _.get(
            config,
            'common.rolloutClientUniqueIdCache',
            false,
        );
        if (rolloutClientUniqueIdCache === false) {
            return this.random(rollout);
        }
        const redisCacheKey = this.getChosenManCacheKey(packageId, rollout, clientUniqueId);
        return redisClient.get(redisCacheKey).then((data) => {
            if (data === '1') {
                return true;
            }
            if (data === '2') {
                return false;
            }
            return this.random(rollout).then((r) => {
                return redisClient
                    .setEx(redisCacheKey, 60 * 60 * 24 * 7, r ? '1' : '2')
                    .then(() => {
                        return r;
                    });
            });
        });
    }

    private async updateCheck(
        target: DeploymentsVersionsInterface | null,
        deploymentKey: string,
        appVersion: string,
        label: string,
        packageHash: string,
    ) {
        const rs: UpdateCheckInfo = {
            packageId: 0,
            downloadURL: '',
            downloadUrl: '',
            description: '',
            isAvailable: false,
            isDisabled: true,
            isMandatory: false,
            appVersion,
            targetBinaryRange: '',
            packageHash: '',
            label: '',
            packageSize: 0,
            updateAppVersion: false,
            shouldRunBinaryVersion: false,
            rollout: 100,
        };
        if (!target?.current_package_id) return rs;
        const pkg = await Packages.findByPk(target.current_package_id);
        if (!pkg || pkg.deployment_id !== target.deployment_id) return rs;
        if (pkg.release_method === RELEASE_METHOD_RESTORE) {
            // 内置 iOS 客户端也可能携带 hash。只有已安装或待启动的 OTA 才有发布号。
            // 保持 isAvailable=false，旧版 SDK 不会尝试下载无文件的指令。
            if (typeof label === 'string' && /^v[0-9]+$/.test(label) && packageHash) {
                rs.shouldRunBinaryVersion = true;
                rs.isDisabled = false;
                rs.label = pkg.label;
                rs.description = pkg.description;
                rs.targetBinaryRange = target.app_version;
            }
            return rs;
        }
        if (pkg.package_hash === packageHash) return rs;
        rs.packageId = pkg.id;
        rs.targetBinaryRange = target.app_version;
        rs.description = pkg.description;
        rs.isDisabled = pkg.is_disabled === 1;
        rs.isAvailable = !rs.isDisabled;
        rs.isMandatory = pkg.is_mandatory === 1;
        rs.packageHash = pkg.package_hash;
        rs.label = pkg.label;
        rs.rollout = pkg.rollout;
        const diff =
            packageHash && !config.common.fullPackageKeys.has(deploymentKey)
                ? await PackagesDiff.findOne({
                      where: { package_id: pkg.id, diff_against_package_hash: packageHash },
                  })
                : null;
        rs.downloadUrl = getBlobDownloadUrl(diff?.diff_blob_url ?? pkg.blob_url);
        rs.downloadURL = rs.downloadUrl;
        rs.packageSize = diff?.diff_size ?? pkg.size;
        return rs;
    }

    private getPackagesInfo(deploymentKey, label) {
        if (_.isEmpty(deploymentKey) || _.isEmpty(label)) {
            return Promise.reject(new AppError('please input deploymentKey and label'));
        }
        return Deployments.findOne({ where: { deployment_key: deploymentKey } })
            .then((dep) => {
                if (_.isEmpty(dep)) {
                    throw new AppError('does not found deployment');
                }
                return Packages.findOne({ where: { deployment_id: dep.id, label } });
            })
            .then((packages) => {
                if (_.isEmpty(packages) || packages.release_method === RELEASE_METHOD_RESTORE) {
                    throw new AppError('does not found packages');
                }
                return packages;
            });
    }

    reportStatusDownload(deploymentKey, label, clientUniqueId) {
        return this.getPackagesInfo(deploymentKey, label).then((packages) => {
            return Promise.all([
                PackagesMetrics.findOne({ where: { package_id: packages.id } }).then((metrics) => {
                    if (metrics) {
                        return metrics.increment('downloaded');
                    }
                    return undefined;
                }),
                LogReportDownload.create({
                    package_id: packages.id,
                    client_unique_id: clientUniqueId,
                }),
            ]);
        });
    }

    private async lockDevice(appid: number, clientUniqueId: string, transaction: Transaction) {
        // Serialize even the first report. Hash collisions only cause extra waiting,
        // since the subsequent lookup uses the complete device ID.
        await sequelize.query('SELECT pg_advisory_xact_lock($1::integer, hashtext($2))', {
            bind: [appid, clientUniqueId],
            transaction,
        });
        return LogReportDeploy.findOne({
            where: {
                appid,
                client_unique_id: clientUniqueId,
                status: [DEPLOYMENT_BINARY, DEPLOYMENT_SUCCEEDED],
            },
            order: [['id', 'DESC']],
            transaction,
        });
    }

    reportStatusDeploy(report: DeployReport) {
        const { deploymentKey, label, clientUniqueId, status } = report;
        return sequelize.transaction(async (transaction) => {
            const deployment = await Deployments.findOne({
                where: { deployment_key: deploymentKey },
                transaction,
            });
            if (!deployment) throw new NotFound('Deployment not found');
            const { appid } = deployment;
            const target =
                status === DEPLOYMENT_BINARY
                    ? null
                    : await Packages.findOne({
                          where: { deployment_id: deployment.id, label },
                          transaction,
                      });
            if (
                status !== DEPLOYMENT_BINARY &&
                (!target || target.release_method === RELEASE_METHOD_RESTORE)
            ) {
                throw new NotFound('Package not found');
            }

            // Anonymous reports can count attempts, but cannot own or transfer an active device.
            let activeId = 0;
            if (clientUniqueId) {
                const current = await this.lockDevice(appid, clientUniqueId, transaction);
                activeId = current?.package_id ?? 0;

                if (status === DEPLOYMENT_FAILED) {
                    const retry = await LogReportDeploy.findOne({
                        where: {
                            appid,
                            client_unique_id: clientUniqueId,
                            package_id: target.id,
                        },
                        order: [['id', 'DESC']],
                        transaction,
                    });
                    if (retry?.status === DEPLOYMENT_FAILED) return;
                } else if (activeId === (target?.id ?? 0)) {
                    return;
                } else if (target && activeId > target.id) {
                    // A CLI rollback creates a new release. An older success for the same
                    // deployment and binary range can arrive after a newer success on retry.
                    const active = await Packages.findByPk(activeId, { transaction });
                    if (
                        active?.deployment_id === target.deployment_id &&
                        active.deployment_version_id === target.deployment_version_id
                    ) {
                        return;
                    }
                }
            } else if (!target) {
                return;
            }

            await LogReportDeploy.create(
                {
                    appid,
                    package_id: target?.id ?? 0,
                    client_unique_id: clientUniqueId,
                    previous_label: report.previousLabel,
                    previous_deployment_key: report.previousDeploymentKey,
                    status,
                },
                { transaction },
            );

            // The device history owns the old count. A client-supplied previous label
            // might be absent, stale, a binary version or belong to a different app.
            await this.updateDeployMetrics(
                status === DEPLOYMENT_FAILED ? 0 : activeId,
                target?.id ?? 0,
                status,
                !!clientUniqueId,
                transaction,
            );
        });
    }

    private async updateDeployMetrics(
        oldId: number,
        targetId: number,
        status: number,
        identified: boolean,
        transaction: Transaction,
    ) {
        // Two devices may switch deployments in opposite directions. Lock in a fixed order.
        const rows = await PackagesMetrics.findAll({
            where: { package_id: [oldId, targetId].filter(Boolean) },
            order: [['package_id', 'ASC']],
            lock: transaction.LOCK.UPDATE,
            transaction,
        });
        const old = rows.find((row) => row.package_id === oldId);
        const target = rows.find((row) => row.package_id === targetId);
        if (targetId && !target) throw new Error('Missing deployment metrics');
        if (old && old.active > 0) await old.decrement('active', { transaction });
        if (target) {
            const counters: ('installed' | 'failed' | 'active')[] = ['installed'];
            if (status === DEPLOYMENT_FAILED) counters.push('failed');
            else if (identified) counters.push('active');
            await target.increment(counters, { transaction });
        }
    }
}

export const clientManager = new ClientManager();
