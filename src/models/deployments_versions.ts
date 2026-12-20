import { DataTypes, Model } from 'sequelize';
import { sequelize } from '../core/utils/connections';

export interface DeploymentsVersionsInterface extends Model {
    id: number;
    deployment_id: number;
    app_version: string;
    current_package_id: number;
    min_version: string;
    max_version: string;
    created_at: Date;
    updated_at: Date;
}

export const DeploymentsVersions = sequelize.define<DeploymentsVersionsInterface>(
    'DeploymentsVersions',
    {
        id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            autoIncrement: true,
            primaryKey: true,
        },
        deployment_id: DataTypes.INTEGER,
        app_version: DataTypes.STRING,
        current_package_id: DataTypes.INTEGER,
        min_version: DataTypes.DECIMAL(20, 0),
        max_version: DataTypes.DECIMAL(20, 0),
        created_at: DataTypes.DATE,
        updated_at: DataTypes.DATE,
    },
    {
        tableName: 'deployments_versions',
        underscored: true,
        paranoid: true,
    },
);
