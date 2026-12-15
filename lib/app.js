/**
 * @param {typeof import('./factories.js').default} MAKE 
 */
export default (MAKE, logLevel, allowedLogLevels, antiCsrfToken) => {
    const geoIP = MAKE.geoIP();
    const htmlResources = MAKE.htmlResources();
    const whitelistStore = MAKE.whitelist();
    const app = MAKE.crumbware();

    // initialize stuff common to all routes
    app.use(null, (req, res) => {
        res.local = {};
        res.local.URL = MAKE.parsedURL(req.url, 'http://ignore.this');
        res.local.logger = MAKE.logger(logLevel, allowedLogLevels);
        res.local.remoteIP = req.socket.remoteAddress;
        res.local.logger.addMeta('remote_ip', res.local.remoteIP);
    });

    // only GET requests allowed
    app.use(null, (req, res) => {
        if ('GET' !== req.method) {
            res.local.logger.error(`Unsupported method "${req.method}" attempt.`);
            res.statusCode = 405;
            res.end('METHOD NOT ALLOWED');
        }
    });

    // explicit approve/reject routes, for reference/testing
    app.use(new RegExp("^/approve/?$"), (_, res) => {
        res.local.logger.info('Explicit approve.');
        res.statusCode = 200;
        res.end('APPROVED');
    });
    app.use(new RegExp("^/reject/?$"), (_, res) => {
        res.local.logger.info('Explicit reject.');
        res.statusCode = 403;
        res.end('REJECTED');
    });

    // setup stuff common to both verify and admin routes
    app.use(null, (_, res) => {
        res.local.whitelistStore = whitelistStore;
    });

    // handle verify
    app.use(new RegExp("^/verify/?$"),
        MAKE.verify_getProxyConfig(),

        MAKE.verify_exclusions(),
        MAKE.verify_geoip(geoIP),

        MAKE.verify_selectWhitelist(whitelistStore),
        MAKE.verify_expirations(),
        MAKE.verify_logout(),
        MAKE.verify_checkWhitelist(),
        MAKE.verify_key(),
        MAKE.verify_totp(),
        MAKE.verify_addToWhitelist(),

        (_, res) => {
            res.statusCode = 200;
            res.local.logger.debug('Allowed.');
            res.end();
        },
    );

    // handle admin routes
    app.use(new RegExp("^/admin/whitelist/?$"), MAKE.admin_whitelist(antiCsrfToken, geoIP, htmlResources));
    app.use(new RegExp("^/admin/delete/?$"), MAKE.admin_delete(antiCsrfToken));

    // fallback handlers for unknown routes and uncaught errors
    app.use(null,
        (_, res) => {
            res.local.logger.addMeta('path', res.local.URL.pathname, true);
            res.local.logger.error('Route not found.');
            res.statusCode = 404;
            res.end('NOT FOUND');
        },
        (_, req, res) => {
            // could've gotten here via throw, make sure local entries exist
            if (res?.local?.logger) {
                res.local.logger.addMeta('path', res?.local?.URL ? res.local.URL.pathname : req.url, true);
                res.local.logger.crit('Server error.');
            }
            res.statusCode = 500;
            res.end('FATAL ERROR');
        },
    );

    return app;
};

