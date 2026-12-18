export default (F, antiCsrfToken) => (_, res) => {
    const now = F.date();

    res.write('<head>');
    res.write('<title>Whitelist overview</title>');
    res.write('<script type="text/javascript">');
    res.write(F.static.js);
    res.write('</script>');
    res.write('<style type="text/css">');
    res.write(F.static.css);
    res.write('</style>');
    res.write('</head>');
    res.write('<body>');
    // res.write('<ul id="pages"><li class="selected">Whitelist status</li><li>Blacklist</li></ul>');
    if (res.local.whitelistStore.size === 0) res.write(`<p>No whitelists have been accessed.</p>`);
    for (const [name, whitelist] of res.local.whitelistStore) {
        res.write('<table class="store-list">');
        res.write(`<caption>${name ? `Whitelist "${name}"` : 'Default whitelist'}</caption>`);
        res.write('<thead><tr><th>IP<th>Key<th>Country<th>Created<th>(expires in)<th>Last accessed<th>(expires in)');
        if (whitelist.size === 0) res.write('<th>&nbsp;'); else res.write(`<th><a class="kill" href="/admin/delete?token=${antiCsrfToken}&whitelist=${name}&ip=all">kill all</a>`);
        res.write('<tbody>');
        for (const [ip, entry] of whitelist) {
            res.write(`<tr><td class="${ip === res.local.remoteIP ? 'you' : ''}">${ip}`);
            res.write(`<td>${entry.usedKey[0] + '...'}`);
            res.write(`<td>${F.geoIP.get(ip)?.country?.iso_code || '&mdash;'}`);

            res.write(`<td>${F.timeLib.logTimestamp(F.date, entry.createdAt)}`);
            res.write(`<td class="expiration">${F.timeLib.humanInterval(entry.createdAt + entry.fixedTimeout - now) || 'expired!'}`);

            res.write(`<td>${F.timeLib.logTimestamp(F.date, entry.lastUpdatedAt)}`);
            res.write(`<td class="expiration">${F.timeLib.humanInterval(entry.lastUpdatedAt + entry.slidingTimeout - now) || 'expired!'}`);

            res.write(`<td><a class="del" href="/admin/delete?token=${antiCsrfToken}&ip=${encodeURI(ip)}&whitelist=${encodeURI(name)}" title="kick out this IP">delete</a>`);
        }
        res.write('</table>');
    }
    res.write('</body>');

    res.statusCode = 200;
    res.local.logger.setStatusCode(res.statusCode);
    res.local.logger.addMeta('action', 'ADMIN_STATUS');
    res.local.logger.info('Viewed whitelist status.');
    res.end();
};
