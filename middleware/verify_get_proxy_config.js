export default F => (req, res) => {
    const allHeaders = req.headersDistinct || {};
    const getHeaders = headerName => Array.isArray(allHeaders[headerName]) ? allHeaders[headerName] : [];
    // extract and preserve proxy parameters
    res.local.accessKeys = getHeaders('x-nipw-key');
    res.local.keyIsolation = (String(getHeaders('x-nipw-key-isolation')[0]).toLowerCase() !== 'disabled');
    res.local.totpSecrets = getHeaders('x-nipw-totp');
    res.local.goodCountries = getHeaders('x-nipw-geoip-allow');
    res.local.badCountries = getHeaders('x-nipw-geoip-deny');
    res.local.excludeRanges = getHeaders('x-nipw-ip-exclude'); 
    res.local.anyLegacyNetmasks = !!(getHeaders('x-nipw-netmask-allow').length || getHeaders('x-nipw-netmask-deny').length);
    res.local.fixedTimeout = F.timeLib.parseInterval(getHeaders('x-nipw-fixed-timeout')[0] || '') || 72e5;
    res.local.slidingTimeout = F.timeLib.parseInterval(getHeaders('x-nipw-sliding-timeout')[0] || '') || 3e5;
    res.local.originalURI = getHeaders('x-original-uri')[0] || '';
    res.local.forwardedIP = getHeaders('x-forwarded-for')[0] || '';
    // FIXME: what if fwd ip is empty, or invalid? we should stop; also move this check higher
    // extract query string values in format ?key:totp
    const url = F.parsedURL(res.local.originalURI, 'http://ignore.this');
    const params = (url.search || '').match(/^\?([^:]*)(?::([^:]+))?/) || [];
    res.local.visitorKey = params[1] || '';
    res.local.logger.addScrubString(res.local.visitorKey != 'LOGOUT' ? res.local.visitorKey : '');
    res.local.accessKeys.map(res.local.logger.addScrubString);
    res.local.visitorTOTP = params[2] || '';
    res.local.logger.addScrubString(res.local.visitorTOTP);
    // apply relevant values to logger
    res.local.logger.addMeta('forwarded_ip', res.local.forwardedIP);
    res.local.logger.addMeta('orig_uri', res.local.originalURI, true);
    res.local.logger.addMeta('host', getHeaders('x-forwarded-host')[0] || '');
};
