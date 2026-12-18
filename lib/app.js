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

/**
 * @param {typeof import('./factories.js').default} F
 */
export default (F, logLevel, allowedLogLevels, antiCsrfToken) => {
    const whitelistStore = F.whitelist();
    const app = F.crumbware();

    // initialize stuff common to all routes
    app.use(null, (req, res) => {
        res.local = {};
        res.local.URL = F.parsedURL(req.url, 'http://ignore.this');
        res.local.logger = F.logger(logLevel, allowedLogLevels);
        res.local.remoteIP = req.socket.remoteAddress;
        res.local.logger.addMeta('remote_ip', res.local.remoteIP);
    });

    // only GET requests allowed
    app.use(null, (req, res) => {
        if ('GET' !== req.method) {
            res.local.logger.error(`Unsupported method "${req.method}" attempt.`);
            res.statusCode = 405;
            res.local.logger.setStatusCode(res.statusCode);
            res.end('METHOD NOT ALLOWED');
        }
    });

    // explicit approve/reject routes, for reference/testing
    app.use(new RegExp("^/approve/?$"), (_, res) => {
        res.statusCode = 200;
        res.local.logger.setStatusCode(res.statusCode);
        res.local.logger.addMeta('action', 'TEST_APPROVE');
        res.local.logger.info('Explicit approve.');
        res.end('APPROVED');
    });
    app.use(new RegExp("^/reject/?$"), (_, res) => {
        res.statusCode = 403;
        res.local.logger.setStatusCode(res.statusCode);
        res.local.logger.info('Explicit reject.');
        res.end('REJECTED');
    });

    // setup stuff common to both verify and admin routes
    app.use(null, (_, res) => {
        res.local.whitelistStore = whitelistStore;
    });

    // handle verify
    app.use(new RegExp("^/verify/?$"),
        mVerify_getProxyConfig(F),
        mVerify_exclusions(F),
        mVerify_geoip(F),
        mVerify_selectWhitelist(F, whitelistStore),
        mVerify_expirations(F),
        mVerify_logout,
        mVerify_checkWhitelist(F),
        mVerify_key,
        mVerify_totp(F),
        mVerify_addToWhitelist(F),
        (_, res) => {
            res.statusCode = 200;
            res.local.logger.setStatusCode(res.statusCode);
            res.local.logger.addMeta('action', 'VERIFY_ALLOWED');
            res.local.logger.debug('Allowed.');
            res.end();
        },
    );

    // handle admin routes
    app.use(new RegExp("^/admin/whitelist/?$"), mAdmin_whitelist(F, antiCsrfToken));
    app.use(new RegExp("^/admin/delete/?$"), mAdmin_delete(F, antiCsrfToken));

    // fallback handlers for unknown routes and uncaught errors
    app.use(null,
        (_, res) => {
            res.local.logger.addMeta('path', res.local.URL.pathname, true);
            res.statusCode = 404;
            res.local.logger.setStatusCode(res.statusCode);
            res.local.logger.error('Route not found.');
            res.end('NOT FOUND');
        },
        (_, req, res) => {
            // could've gotten here via throw, make sure local entries exist
            res.statusCode = 500;
            if (res?.local?.logger) {
                res.local.logger.setStatusCode(res.statusCode);
                res.local.logger.addMeta('path', res?.local?.URL ? res.local.URL.pathname : req.url, true);
                res.local.logger.crit('Server error.');
            }
            res.end('FATAL ERROR');
        },
    );

    return app;
};

