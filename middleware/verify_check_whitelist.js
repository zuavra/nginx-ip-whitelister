export default
(dateFactory) =>
(_, res) => {
    if (res.local.accessKeys.length === 0 && res.local.totpSecrets.length === 0) {
        return;
    }

    const entry = res.local.whitelist.get(res.local.forwardedIP);

    if (entry) {
        // update the last access time
        res.local.whitelist.set(res.local.forwardedIP,
            Object.assign({}, entry, {
                lastUpdatedAt: dateFactory().getTime(),
            })
        );

        res.statusCode = 200;
        res.local.logger.debug('IP found. Allowed.');
        return res.end();
    }

    res.local.logger.queue('IP not found.');
};
