export default F => (_, res) => {
    const allow = res.local.goodCountries;
    const deny = res.local.badCountries;

    if ((allow.length || deny.length)) {
        if (F.isPrivateIP(res.local.forwardedIP)) {
            res.local.logger.queue('Forwarded IP is private, skips country check.');
            return;
        }

        const geoLocation = F.geoIP.get(res.local.forwardedIP);
        const countryCode = geoLocation?.country?.iso_code;

        if (countryCode) {
            res.local.logger.addMeta('forwarded_ip_country', countryCode);
            res.local.ipCountryCode = countryCode;
        }

        if (allow.length) {
            if (countryCode && allow.indexOf(countryCode) != -1) {
                res.local.logger.queue(`IP matched allowed country ${countryCode}.`);
                return;
            }
            res.statusCode = 403;
            res.local.logger.setStatusCode(res.statusCode);
            res.local.logger.queue('Did not match any allowed countries.');
            res.local.logger.setBadReject();
            res.local.logger.warn('Rejected.');
            return res.end();
        }

        if (deny.length) {
            if (!countryCode) {
                res.local.logger.elevate('notice');
                res.local.logger.queue(`Could not determine country, cannot deny.`);
                return;
            }
            if (deny.indexOf(countryCode) != -1) {
                res.statusCode = 403;
                res.local.logger.setStatusCode(res.statusCode);
                res.local.logger.queue(`IP matched denied country ${countryCode}.`);
                res.local.logger.setBadReject();
                res.local.logger.warn(`Rejected.`);
                return res.end();
            }
            res.local.logger.queue(`IP did not match any denied country.`);
        }
    }
};
