export default
(dateFactory) =>
(_, res) => {
    // Do not care if no access keys are defined. A whitelist may be used by
    // more than one proxy host, or the reverse proxy may have restarted with
    // a different config, or this app may be shared by multiple proxies.
    // The currently selected whitelist may still contain IPs

    const deleted = 0;
    for (const [fwdIP, entry] of res.local.whitelist) {
        const now = dateFactory().getTime();
        if (now - entry.createdAt > res.local.fixedTimeout
            || now - entry.lastModifiedAt > res.local.slidingTimeout
        ) {
            res.local.whitelist.delete(fwdIP);
            deleted++;
        }
    }

    if (deleted) {
        res.local.logger.queue(`${deleted} expired keys deleted from whitelist.`);
    }
}