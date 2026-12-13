export default
(dateFactory) =>
(_, res) => {
    const deleted = 0;
    for (const [fwdIP, entry] of res.local.whitelist) {
        const now = dateFactory().getTime();
        if (now - entry.createdAt > res.local.fixedTimeout
            || now - entry.lastUpdatedAt > res.local.slidingTimeout
        ) {
            res.local.whitelist.delete(fwdIP);
            deleted++;
        }
    }

    if (deleted) {
        res.local.logger.queue(`${deleted} expired keys deleted from whitelist.`);
    }
}