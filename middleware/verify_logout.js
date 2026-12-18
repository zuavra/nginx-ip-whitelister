export default (_, res) => {
    if (res.local.accessKeys.length === 0 && res.local.totpSecrets.length === 0) {
        return;
    }

    if ('logout' === res.local.visitorKey.toLowerCase()) {
        res.local.logger.queue('Logout used.');
        const entry = res.local.whitelist.get(res.local.forwardedIP);
        if (entry) {
            res.local.whitelist.delete(res.local.forwardedIP);
            res.local.logger.elevate('notice');
            res.local.logger.queue('IP deleted.');
        }
        else {
            res.local.logger.queue('IP not found.');
        }
        res.statusCode = 403;
        res.local.logger.setStatusCode(res.statusCode);
        res.local.logger.addMeta('action', 'VERIFY_LOGOUT');
        // do not set bad outcome here, it's a legit reject after a logout
        res.local.logger.debug('Rejected.');
        return res.end();
    }
};
