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

const mmdbReader = new Reader(
    fs.readFileSync('./dbip-country-lite-2026-07.mmdb')
);
const htmlResources = {
    css: fs.readFileSync('./static/style.css'),
    js: fs.readFileSync('./static/script.js'),
};

const F = {};

F.app = function (logLevel, allowedLogLevels, antiCsrfToken) {
    // pass `this` as param here to lend the caller the ability to bind a mocked test double
    return createApp(this, logLevel, allowedLogLevels, antiCsrfToken);
};

F.console = console;
F.timeLib = timeLib;
F.isPrivateIP = isPrivateIP;
F.calculateTOTP = createTOTP;
F.geoIP = mmdbReader;
F.static = htmlResources;

F.whitelist = () => { return new Map(); };
F.crumbware = () => new Crumbware(http.createServer(), URL);
F.date = (timestamp) => (timestamp ? new Date(timestamp) : new Date());
F.parsedURL = (uri, base) => new URL(uri, base);
F.netmask = (netmaskNotation) => new Netmask(netmaskNotation);

F.logger = function (logLevel, definedLevels) {
    const that = this;
    return new StructLogger(
        logLevel,
        definedLevels,
        function () { return that.timeLib.logTimestamp(that.date); },
        that.console
    );
};

export default F;
