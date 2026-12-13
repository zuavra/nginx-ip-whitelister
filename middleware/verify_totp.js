export default
(calculateTOTP) =>
(_, res) => {
    if (res.local.totpSecrets.length === 0) {
        res.local.logger.queue(`No TOTP defined.`);
        return;
    }
    if (res.local.visitorTOTP) {
        const secrets = res.local.totpSecrets;
        for (let i = 0; i < secrets.length; i++) {
            const totp = calculateTOTP(secrets[i]);
            if (totp === res.local.visitorTOTP) {
                res.local.logger.elevate('notice');
                res.local.logger.queue(`TOTP matched secret #${i}.`);
                return;
            }
        }
    }
    res.statusCode = 403;
    res.local.logger.debug('No TOTP secrets matched. Rejected.');
    return res.end();
};
