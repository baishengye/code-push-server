import { DataTypes, Model } from 'sequelize';
import { sequelize } from '../core/utils/connections';

interface DeploymentsInterface extends Model {
    id: number;
    appid: number;
    name: string;
    description: string;
    deployment_key: string;
    last_deployment_version_id: number;
    label_id: number;
    created_at: Date;
    updated_at: Date;
}

export const Deployments = sequelize.define<DeploymentsInterface>(
    'Deployments',
    {
        id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            autoIncrement: true,
            primaryKey: true,
        },
        appid: DataTypes.INTEGER,
        name: DataTypes.STRING,
        description: DataTypes.STRING,
        deployment_key: DataTypes.STRING,
        last_deployment_version_id: DataTypes.INTEGER,
        label_id: DataTypes.INTEGER,
        created_at: DataTypes.DATE,
        updated_at: DataTypes.DATE,
    },
    {
        tableName: 'deployments',
        underscored: true,
        paranoid: true,
    },
);
