export default F => (_, res) => {
    let deleted = 0;
    for (const [fwdIP, entry] of res.local.whitelist) {
        const now = F.date().getTime();
        if (now - entry.createdAt > res.local.fixedTimeout
            || now - entry.lastUpdatedAt > res.local.slidingTimeout
        ) {
            res.local.whitelist.delete(fwdIP);
            deleted++;
        }
    }

    if (deleted) {
        res.local.logger.queue(`${deleted} expired key(s) deleted from whitelist.`);
    }
}