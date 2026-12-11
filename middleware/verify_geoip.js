export default
(geoIP, isPrivateIP) =>
(_, res) => {
    const allow = res.local.goodCountries;
    const deny = res.local.badCountries;

    if ((allow.length || deny.length)) {
        if (isPrivateIP(res.local.forwardedIP)) {
            res.local.logger.queue('Forwarded IP is private, skips country check.');
            return;
        }

        const geoLocation = geoIP.get(res.local.forwardedIP);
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
            res.local.logger.warn('Did not match any allowed countries. Rejected.');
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
                res.local.logger.warn(`IP matched denied country ${countryCode}. Rejected.`);
                return res.end();
            }
        }
    }
};
