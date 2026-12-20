import { RequestHandler } from 'express';
import { DEPLOYMENT_BINARY, DEPLOYMENT_FAILED, DEPLOYMENT_SUCCEEDED } from '../core/const';
import { clientManager } from '../core/services/client-manager';

function field(value: unknown): string {
    return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

// Both acquisition API versions report a binary launch without a label or status.
export const reportDeploy: RequestHandler = (req, res, next) => {
    const { body } = req;
    const deploymentKey = field(body.deployment_key ?? body.deploymentKey);
    const clientUniqueId = field(body.client_unique_id ?? body.clientUniqueId);
    const previousLabel = field(
        body.previous_label_or_app_version ?? body.previousLabelOrAppVersion,
    );
    const previousDeploymentKey = field(body.previous_deployment_key ?? body.previousDeploymentKey);
    const label = field(body.label);
    let status: number;
    if (label && body.status === 'DeploymentSucceeded') {
        status = DEPLOYMENT_SUCCEEDED;
    } else if (label && body.status === 'DeploymentFailed') {
        status = DEPLOYMENT_FAILED;
    } else if (!body.label && !body.status && field(body.app_version ?? body.appVersion)) {
        status = DEPLOYMENT_BINARY;
    } else {
        res.status(400).send('Invalid deployment status');
        return;
    }
    if (
        !deploymentKey ||
        deploymentKey.length > 64 ||
        clientUniqueId.length > 100 ||
        previousDeploymentKey.length > 64 ||
        previousLabel.length > 100 ||
        label.length > 20
    ) {
        res.status(400).send('Invalid deployment report');
        return;
    }

    // Only acknowledge committed writes. The SDK can retry a transient database failure.
    clientManager
        .reportStatusDeploy({
            deploymentKey,
            clientUniqueId,
            previousLabel,
            previousDeploymentKey,
            label,
            status,
        })
        .then(() => res.send('OK'))
        .catch(next);
};
