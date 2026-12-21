import express from 'express';
import validator from 'validator';
import { AppError } from '../core/app-error';
import { checkToken, Req } from '../core/middleware';
import { accountManager } from '../core/services/account-manager';
import { Users } from '../models/users';

export const accountRouter = express.Router();

// Only the built-in administrator signed in through /auth/login can provision users.
// Existing automation access keys should not gain user-management privileges.
function canManageUsers(req: Req) {
    return req.users.username === 'admin' && req.authMethod === 'session';
}

accountRouter.get('/', checkToken, (req: Req, res) => {
    const account = {
        email: req.users.email,
        linkedProviders: [],
        name: req.users.username,
        canManageUsers: canManageUsers(req),
    };
    res.send({ account });
});

accountRouter.use('/users', checkToken, (req: Req, res, next) => {
    if (!canManageUsers(req)) {
        res.status(403).send('仅管理员可在控制台管理账号');
        return;
    }
    next();
});

accountRouter.get('/users', async (_req, res, next) => {
    try {
        const users = await Users.findAll({
            attributes: ['username', 'email', 'created_at'],
            order: [['id', 'DESC']],
        });
        res.send({ users });
    } catch (error) {
        next(error);
    }
});

accountRouter.post('/users', async (req: Req, res, next) => {
    const email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
    const { password } = req.body;
    if (email.length > 100 || !validator.isEmail(email)) {
        res.status(400).send('请填写有效邮箱');
        return;
    }
    if (
        typeof password !== 'string' ||
        password !== password.trim() ||
        password.length < 8 ||
        Buffer.byteLength(password) > 72
    ) {
        res.status(400).send('初始密码至少 8 位、最多 72 字节，首尾不能有空格');
        return;
    }
    try {
        const user = await accountManager.register(email, password);
        req.logger.info('admin created account', { uid: req.users.id, createdUid: user.id });
        res.status(201).send({ email: user.email });
    } catch (error) {
        if (error instanceof AppError) {
            res.status(409).send(error.message);
            return;
        }
        next(error);
    }
});
