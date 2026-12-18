export default F => (_, res) => {
    if (res.local.anyLegacyNetmasks) {
        res.statusCode = 403;
        res.local.logger.setStatusCode(res.statusCode);
        res.local.logger.queue('Legacy netmask detected.');
        res.local.logger.debug('Rejected.');
        return res.end();
    }

    const exclusions = res.local.excludeRanges;
    if (exclusions.length) {
        for (let i = 0; i < exclusions.length; i++) {
            const netmask = exclusions[i];
            const range = F.netmask(netmask);
            if (range.contains(res.local.forwardedIP)) {
                res.statusCode = 200;
                res.local.logger.setStatusCode(res.statusCode);
                res.local.logger.addMeta('action', 'VERIFY_EXCLUDED');
                res.local.logger.queue(`IP matched exclusion range ${netmask}.`);
                res.local.logger.debug(`Allowed.`);
                return res.end();
            }
        }
    }
};
