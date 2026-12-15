import fs from 'node:fs';
import http from 'node:http';
import { URL } from 'node:url';

import Crumbware from "crumbware";
import { Reader } from 'mmdb-lib';
import { Netmask } from 'netmask';
import { createTOTP } from "totp-auth";

import createApp from './app.js';
import StructLogger from './structLogger.js';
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

F.app = function (logLevel, allowedLogLevels, antiCsrfToken) {
    // pass `this` as param here to lend the caller the ability to bind a mocked test double
    return createApp(this, logLevel, allowedLogLevels, antiCsrfToken);
};

//=================================================================================================
// MEMBERS IN THIS AREA ARE PURE DIRECT EXTERNAL REFERENCES, BROUGHT INSIDE ONLY SO THEY CAN BE MOCKED
//=================================================================================================
F.console = console;
F.timeLib = timeLib;
F.isPrivateIP = isPrivateIP;
F.calculateTOTP = createTOTP;

//=================================================================================================
// THESE MEMBERS DO NOT USE `this` (DO NOT REFERENCE OTHER MEMBERS) SO THEY'RE ALL ARROWS
//=================================================================================================
F.geoIP = () => new Reader(
    fs.readFileSync('./dbip-country-lite-2026-07.mmdb')
);
F.htmlResources = () => ({
    css: fs.readFileSync('./static/style.css'),
    js: fs.readFileSync('./static/script.js'),
});
F.whitelist = () => { return new Map(); };
F.crumbware = () => new Crumbware(http.createServer(), URL);
F.date = (timestamp) => (timestamp ? new Date(timestamp) : new Date());
F.parsedURL = (uri, base) => new URL(uri, base);
F.netmask = (netmaskNotation) => new Netmask(netmaskNotation);

//=================================================================================================
// FROM THIS POINT ONWARDS ALL MEMBERS USE `this` AND REFERENCE OTHER MEMBERS
//=================================================================================================
F.logger = function (logLevel, definedLevels) {
    const that = this;
    return new StructLogger(
        logLevel,
        definedLevels,
        function () { return that.timeLib.logTimestamp(that.date); },
        that.console
    );
};

F.verify_getProxyConfig = function () { return mVerify_getProxyConfig(this.parsedURL, this.timeLib.parseInterval); };
F.verify_exclusions = function () { return mVerify_exclusions(this.netmask); };
F.verify_geoip = function (geoIP) { return mVerify_geoip(geoIP, this.isPrivateIP); };
F.verify_selectWhitelist = function (whitelistStore) { return mVerify_selectWhitelist(whitelistStore, this.whitelist); };
F.verify_expirations = function () { return mVerify_expirations(this.date); };
F.verify_logout = () => mVerify_logout;
F.verify_checkWhitelist = function () { return mVerify_checkWhitelist(this.date); };
F.verify_key = () => mVerify_key;
F.verify_totp = function () { return mVerify_totp(this.calculateTOTP); };
F.verify_addToWhitelist = function () { return mVerify_addToWhitelist(this.date); };

F.admin_whitelist = function (antiCsrfToken, geoIP, htmlResources) {
    return mAdmin_whitelist(
        antiCsrfToken, this.date, geoIP, this.timeLib.humanInterval,
        this.timeLib.logTimestamp, htmlResources
    );
};
F.admin_delete = function (antiCsrfToken) {
    return mAdmin_delete(antiCsrfToken, this.whitelist);
};

export default F;
