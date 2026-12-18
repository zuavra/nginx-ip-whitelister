export default F => (_, res) => {
    if (res.local.totpSecrets.length === 0) {
        res.local.logger.queue(`No TOTP defined.`);
        return;
    }
    if (res.local.visitorTOTP) {
        const secrets = res.local.totpSecrets;
        for (let i = 0; i < secrets.length; i++) {
            const totp = F.calculateTOTP(secrets[i]);
            if (totp === res.local.visitorTOTP) {
                // FIXME: scrub totp code
                res.local.logger.elevate('notice');
                res.local.logger.queue(`TOTP matched secret #${i}.`);
                return;
            }
        }
    }
    res.statusCode = 403;
    res.local.logger.setStatusCode(res.statusCode);
    res.local.logger.queue('No TOTP secrets matched.');
    res.local.logger.setBadReject();
    res.local.logger.debug('Rejected.');
    return res.end();
};
