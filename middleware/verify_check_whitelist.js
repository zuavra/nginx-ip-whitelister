export default F => (_, res) => {
    if (res.local.accessKeys.length === 0 && res.local.totpSecrets.length === 0) {
        return;
    }

    const entry = res.local.whitelist.get(res.local.forwardedIP);

    if (entry) {
        // update the last access time
        res.local.whitelist.set(res.local.forwardedIP,
            Object.assign({}, entry, {
                lastUpdatedAt: F.date().getTime(),
            })
        );

        res.statusCode = 200;
        res.local.logger.setStatusCode(res.statusCode);
        res.local.logger.addMeta('action', 'VERIFY_WHITELISTED');
        res.local.logger.queue('IP found in whitelist.');
        res.local.logger.debug('Allowed.');
        return res.end();
    }

    res.local.logger.queue('IP not found in whitelist.');
};
