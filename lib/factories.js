import createApp from './app.js';
import Crumbware from "crumbware";
import StructLogger from './structLogger.js';
import { URL } from 'node:url';
import { Reader } from 'mmdb-lib';
import { Netmask } from 'netmask';
import http from 'node:http';
import fs from 'node:fs';
import { createTOTP } from "totp-auth";
import * as timeLib from "./time.js";
import isPrivateIP from './private_ip.js';

import mVerify_selectWhitelist from '../middleware/verify_select_whitelist.js';
import mVerify_exclusions from '../middleware/verify_exclusions.js';
import mVerify_checkWhitelist from '../middleware/verify_check_whitelist.js';
import mVerify_getProxyConfig from '../middleware/verify_get_proxy_config.js';
import mVerify_key from '../middleware/verify_key.js';
import mVerify_geoip from '../middleware/verify_geoip.js';
import mVerify_addToWhitelist from '../middleware/verify_add_whitelist.js';
import mVerify_totp from '../middleware/verify_totp.js';
import mVerify_logout from '../middleware/verify_logout.js';
import mVerify_expirations from '../middleware/verify_expirations.js';

import mAdmin_whitelist from '../middleware/admin_whitelist.js';
import mAdmin_delete from '../middleware/admin_delete.js';

const F = {};

F.app = (logLevel, allowedLogLevels, antiCsrfToken) => createApp(F, logLevel, allowedLogLevels, antiCsrfToken);

F.mmdbReader = () => new Reader(
    fs.readFileSync('./dbip-country-lite-2026-07.mmdb')
);
F.htmlResources = () => ({
    css: fs.readFileSync('./static/style.css'),
    js: fs.readFileSync('./static/script.js'),
});
F.whitelist = () => { return new Map(); };
F.crumbware = () => new Crumbware(http.createServer(), URL);
F.date = (timestamp) => { return timestamp ? new Date(timestamp) : new Date(); };
F.parsedURL = (uri, base) => new URL(uri, base);
F.netmask = (netmaskNotation) => new Netmask(netmaskNotation);
F.timestamp = () => timeLib.logTimestamp(F.date);
F.logger = (logLevel, definedLevels) => new StructLogger(logLevel, definedLevels, F.timestamp);

F.verify_getProxyConfig = () => mVerify_getProxyConfig(F.parsedURL, timeLib.parseInterval);
F.verify_exclusions = () => mVerify_exclusions(F.netmask);
F.verify_geoip = (geoIP) => mVerify_geoip(geoIP, isPrivateIP);
F.verify_selectWhitelist = (whitelistStore) => mVerify_selectWhitelist(whitelistStore, F.whitelist);
F.verify_expirations = () => mVerify_expirations(F.date);
F.verify_logout = () => mVerify_logout;
F.verify_checkWhitelist = () => mVerify_checkWhitelist(F.date);
F.verify_key = () => mVerify_key;
F.verify_totp = () => mVerify_totp(createTOTP);
F.verify_addToWhitelist = () => mVerify_addToWhitelist(F.date);

F.admin_whitelist = (antiCsrfToken, geoIP, htmlResources) => mAdmin_whitelist(antiCsrfToken, F.date, geoIP, timeLib.humanInterval, timeLib.logTimestamp, htmlResources);
F.admin_delete = (antiCsrfToken) => mAdmin_delete(antiCsrfToken, F.whitelist);

export default F;
