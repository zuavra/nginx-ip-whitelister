export default (F, antiCsrfToken) => (_, res) => {
    const token = res.local.URL.searchParams.get('token') || '';
    if (antiCsrfToken !== token) {
        res.statusCode = 403;
        res.local.logger.setStatusCode(res.statusCode);
        res.local.logger.warn(`Missing anti-CSRF token.`);
        return res.end('CSRF ATTEMPT');
    }
    const name = res.local.URL.searchParams.get('whitelist') || '';
    if (!res.local.whitelistStore.has(name)) {
        res.statusCode = 400;
        res.local.logger.setStatusCode(res.statusCode);
        res.local.logger.warn(`No such whitelist: ${name}.`);
        return res.end('NO SUCH WHITELIST');
    }
    const ip = res.local.URL.searchParams.get('ip') || '';
    if (!ip) {
        res.statusCode = 400;
        res.local.logger.setStatusCode(res.statusCode);
        res.local.logger.warn(`No IP provided.`);
        return res.end('IP REQUIRED');
    }

    const whitelist = res.local.whitelistStore.get(name);
    if (ip !== 'all') {
        if (whitelist.has(ip)) {
            whitelist.delete(ip);
            res.local.logger.addMeta('action', 'ADMIN_DELETE_IP');
            res.local.logger.info(`Deleted IP ${ip} from ${name ? `whitelist "${name}"` : `default whitelist`}.`);
        }
        else {
            res.statusCode = 400;
            res.local.logger.setStatusCode(res.statusCode);
            res.local.logger.warn(`No such IP ${ip} in ${name ? `whitelist "${name}"` : `default whitelist`}.`);
            return res.end('NO SUCH IP');
        }
    }
    else {
        res.local.whitelistStore.set(name, F.whitelist());
        res.local.logger.addMeta('action', 'ADMIN_DELETE_WHITELIST');
        res.local.logger.info(`${name ? `Whitelist "${name}"` : `Default whitelist`} was reset.`);
    }

    res.statusCode = 303;
    res.setHeader('Location', '/admin/whitelist');
    res.end();
};
