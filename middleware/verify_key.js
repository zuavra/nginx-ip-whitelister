export default (_, res) => {
    if (res.local.accessKeys.length === 0) {
        res.local.logger.queue(`No keys defined.`);
        return;
    }
    if (res.local.visitorKey) {
        const keyPosition = res.local.accessKeys.indexOf(res.local.visitorKey);
        if (keyPosition !== -1) {
            if (res.local.keyIsolation) {
                for (const [fwdIP, entry] of res.local.whitelist) {
                    if (res.local.visitorKey === entry.usedKey) {
                        res.statusCode = 403;
                        res.local.logger.setStatusCode(res.statusCode);
                        res.local.logger.queue(`Key is being used by IP ${fwdIP}.`);
                        res.local.logger.setBadReject();
                        res.local.logger.notice(`Rejected.`);
                        return res.end();
                    }
                }
            }
            res.local.logger.elevate('notice');
            res.local.logger.queue(`Matched key #${keyPosition}.`);
            return;
        }
    }
    res.statusCode = 403;
    res.local.logger.setStatusCode(res.statusCode);
    res.local.logger.queue('No keys matched.');
    res.local.logger.setBadReject();
    res.local.logger.warn('Rejected.');
    return res.end();
};
