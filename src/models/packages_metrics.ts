import { DataTypes, Model } from 'sequelize';
import { sequelize } from '../core/utils/connections';

interface PackagesMetricsInterface extends Model {
    id: number;
    package_id: number;
    active: number;
    downloaded: number;
    failed: number;
    installed: number;
    created_at: Date;
    updated_at: Date;
}

export const PackagesMetrics = sequelize.define<PackagesMetricsInterface>(
    'PackagesMetrics',
    {
        id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            autoIncrement: true,
            primaryKey: true,
        },
        package_id: DataTypes.INTEGER,
        active: DataTypes.INTEGER,
        downloaded: DataTypes.INTEGER,
        failed: DataTypes.INTEGER,
        installed: DataTypes.INTEGER,
        created_at: DataTypes.DATE,
        updated_at: DataTypes.DATE,
    },
    {
        tableName: 'packages_metrics',
        underscored: true,
        paranoid: true,
    },
);
