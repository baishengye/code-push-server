import { DataTypes, Model } from 'sequelize';
import { sequelize } from '../core/utils/connections';

export interface CollaboratorsInterface extends Model {
    id: number;
    appid: number;
    uid: number;
    roles: string;
    created_at: Date;
    updated_at: Date;
}

export const Collaborators = sequelize.define<CollaboratorsInterface>(
    'Collaborators',
    {
        id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            autoIncrement: true,
            primaryKey: true,
        },
        appid: DataTypes.INTEGER,
        uid: DataTypes.INTEGER,
        roles: DataTypes.STRING,
        created_at: DataTypes.DATE,
        updated_at: DataTypes.DATE,
    },
    {
        tableName: 'collaborators',
        underscored: true,
        paranoid: true,
    },
);

export async function findCollaboratorsByAppNameAndUid(uid: number, appName: string) {
    const sql =
        'SELECT b.* FROM apps a JOIN collaborators b ON a.id = b.appid WHERE a.name = :appName AND b.uid = :uid AND a.deleted_at IS NULL AND b.deleted_at IS NULL LIMIT 1';
    const data = await sequelize.query(sql, {
        replacements: { appName, uid },
        model: Collaborators,
    });
    return data.pop();
}
