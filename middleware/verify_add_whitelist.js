export default F => (_, res) => {
    if (res.local.accessKeys.length === 0 && res.local.totpSecrets.length === 0) {
        return;
    }

    const now = F.date().getTime();
    res.local.whitelist.set(res.local.forwardedIP, {
        createdAt: now,
        lastUpdatedAt: now,
        usedKey: res.local.visitorKey,
        countryCode: res.local.ipCountryCode || '',
        // FIXME: these are added so a countdown can be shown in admin, but they can be different per proxy host
        fixedTimeout: res.local.fixedTimeout,
        slidingTimeout: res.local.slidingTimeout,
    });
    res.local.logger.elevate('notice');
    res.local.logger.queue('IP added.');
    res.local.logger.addMeta('action', 'VERIFY_MATCH');
};
