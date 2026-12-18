import FACTORIES from '../lib/factories.js';
import supertest from 'supertest';
import * as sinon from "sinon";
import supportsColor from 'supports-color';

const DEFAULT_LOG_LEVEL = 'crit';
const ADMIN_TOKEN = 'random01234';
const PASS_COLOR = supportsColor.stdout ? '\x1b[1m\x1b[32mPASS\x1b[0m' : 'PASS';
const FAIL_COLOR = supportsColor.stdout ? '\x1b[1m\x1b[31mFAIL\x1b[0m' : 'FAIL';
const KEY_LIST_ONE = ['GoodKey1', 'GoodKey2', 'GoodKey3'];
const KEY_LIST_TWO = ['DifferentKeyA', 'DifferentKeyB'];
const BAD_KEY = 'BadKey';
const IPV4_ONE = '1.2.3.4';
const IPV4_TWO = '5.6.7.8';

const prepareTestApp = (logLevel) => supertest(
    FACTORIES.app(
        logLevel || DEFAULT_LOG_LEVEL,
        ['debug', 'info', 'notice', 'warn', 'error', 'crit'],
        ADMIN_TOKEN
    ).__server
);

class LogTestError extends Error { }

class ConsoleCapture {
    entries = [];
    log(...args) {
        try {
            const json = JSON.parse(args[0]);
            this.entries.push(json);
        } catch (e) {
            console.log(args);
        }
    }
    getEntries() {
        return this.entries;
    }
    reset() {
        entries = [];
    }
}

async function testcase(description, tests, logLevel) {
    const R = prepareTestApp(logLevel);
    for (let i = 0; i < tests.length; i++) {
        try {
            const isLast = !(i < tests.length - 1);
            const T = tests[i];
            let extra = '';
            if ('function' === typeof (T)) {
                await T(R);
            } else {
                const CC = new ConsoleCapture();
                if (T.logTester) {
                    sinon.replace(FACTORIES, 'console', CC);
                }
                if (T.mocks) {
                    extra = extra + 'M';
                    T.mocks.map((M) => sinon.replace(M.target, M.prop, M.mock));
                }
                await T.request(R);
                if (T.logTester) {
                    extra = extra + 'L';
                    T.logTester(CC.getEntries());
                }
            }
            if (isLast) {
                console.log(`${description} [${PASS_COLOR}#${i + 1}/${tests.length}${extra ? '+' + extra : ''}]`);
            }
        } catch (err) {
            console.log(`${description} [${FAIL_COLOR}@${i + 1}/${tests.length}${err instanceof LogTestError ? '@log': ''}]: ${err.message}`)
            break;
        }
        sinon.restore();
    }
}

await testcase("invalid URL // gets 500",
[
    R => R
        .get('//')
        .expect(500, "FATAL ERROR")
]);

await testcase("explicit approve gets 200",
[
    R => R
        .get('/approve')
        .expect(200, "APPROVED")
]);

await testcase("explicit reject gets 403",
[
    R => R
        .get('/reject')
        .expect(403, "REJECTED")
]);

await testcase("root path gets 404",
[
    R => R
        .get('/')
        .expect(404, "NOT FOUND")
]);

await testcase("random path gets 404",
[
    R => R
        .get('/' + (Math.random() + 1).toString(36).substring(7))
        .expect(404, "NOT FOUND")
]);

await testcase("POST method gets 405",
[
    R => R
        .post('/')
        .expect(405, "METHOD NOT ALLOWED")
]);

await testcase("request without any config gets allowed",
[
    R => R
        .get('/verify')
        .expect(200)
]);

await testcase("legacy netmask-allow header denies good requests",
[
    R => R
        .get('/verify')
        .set('x-nipw-netmask-allow', '')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-nipw-key', KEY_LIST_ONE)
        .expect(403)
]);

await testcase("legacy netmask-deny header denies good requests",
[
    R => R
        .get('/verify')
        .set('x-nipw-netmask-deny', '')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-nipw-key', KEY_LIST_ONE)
        .expect(403)
]);

await testcase("request with good key gets allowed",
[
    R => R
        .get('/verify')
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-nipw-key', KEY_LIST_ONE)
        .expect(200)
]);

await testcase("request with bad key gets denied",
[{
    request: R => R
        .get('/verify')
        .set('x-original-uri', `/?${BAD_KEY}`)
        .set('x-nipw-key', KEY_LIST_ONE)
        .expect(403),
    logTester: (messages) => {
        if (messages[0].meta.bad_reject !== true) {
            throw new LogTestError("expected message not seen");
        }
    }
}], 'debug');

await testcase('same IP after good key gets allowed (whitelisted)',
[
    R => R.get('/verify')
            .set('x-forwarded-for', IPV4_ONE)
            .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
            .set('x-nipw-key', KEY_LIST_ONE)
            .expect(200),
    R => R.get('/verify')
            .set('x-forwarded-for', IPV4_ONE)
            .set('x-original-uri', '/')
            .set('x-nipw-key', KEY_LIST_ONE)
            .expect(200),
]);

await testcase("IP exclusion lets you in with a bad key",
[
    R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${BAD_KEY}`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-ip-exclude', IPV4_ONE)
        .expect(200)
]);

await testcase("IP exclusion lets you in without a key",
[
    R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', '/')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-ip-exclude', IPV4_ONE)
        .expect(200)
]);

await testcase("IP exclusion lets you in with a good key",
[
    R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-ip-exclude', IPV4_ONE)
        .expect(200)
]);

await testcase("IP exclusion does not whitelist the IP",
[{
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${BAD_KEY}`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-ip-exclude', IPV4_ONE)
        .expect(200),
    logTester: (_) => { }
}, {
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(403),
    logTester: (messages) => {
        if (messages[0].meta.bad_reject !== true) {
            throw new LogTestError("expected message not seen");
        }
    }
}], 'debug');

await testcase("key isolation is on by default",
[
    R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_TWO)
        .expect(403),
]);

await testcase("key isolation disabled allows key reuse",
[
    R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-key-isolation', 'disabled')
        .expect(200),
    R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_TWO)
        .set('x-nipw-key-isolation', 'disabled')
        .expect(200),
]);

await testcase("IP whitelisted in one list doesn't allow access to another list",
[{
    request: R => R
        .get('/verify?OneList')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: (_) => { }
}, {
    request: R => R
        .get('/verify?OneList')
            .set('x-forwarded-for', IPV4_ONE)
            .set('x-original-uri', '/')
            .set('x-nipw-key', KEY_LIST_ONE)
            .expect(200),
    logTester: (_) => { }
}, {
    request: R => R
        .get('/verify?AnotherList')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', '/')
        .set('x-nipw-key', KEY_LIST_ONE)
        .expect(403),
    logTester: (messages) => {
        if (messages[0].meta.bad_reject !== true) {
            throw new LogTestError("expected message not seen");
        }
    }
}], 'debug');

await testcase("once whitelisted, IP passes even with bad key",
[
    R => R
        .get('/verify?SameList')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    R => R
        .get('/verify?SameList')
        .set('x-nipw-key', KEY_LIST_TWO)
        .set('x-original-uri', `/?${BAD_KEY}`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', '/')
        .expect(200),
]);

await testcase("logout denies and removes previously allowed IP",
[{
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: (_) => { }
}, {
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: (_) => { }
}, {
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', '/?LOGOUT')
        .set('x-forwarded-for', IPV4_ONE)
        .expect(403),
    logTester: (messages) => {
        if (messages[0].meta.bad_reject === true
            || messages[0].meta.action !== 'VERIFY_LOGOUT'
        ) {
            throw new LogTestError("expected message not seen");
        }
    }
}, {
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(403),
    logTester: (_) => { }
}], 'debug');

await testcase("admin delete without token is forbidden",
[
    R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    R => R
        .get(`/admin/delete?token=&ip=${IPV4_ONE}&whitelist=GOODLIST`)
        .expect(403, 'CSRF ATTEMPT'),
]);

await testcase("admin delete with invalid whitelist cannot work",
[
    R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    R => R
        .get(`/admin/delete?token=${ADMIN_TOKEN}&ip=${IPV4_ONE}&whitelist=BADLIST`)
        .expect(400, 'NO SUCH WHITELIST'),
]);

await testcase("admin delete without ip makes no sense",
[
    R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    R => R
        .get(`/admin/delete?token=${ADMIN_TOKEN}&ip=&whitelist=GOODLIST`)
        .expect(400, 'IP REQUIRED'),
]);

await testcase("admin IP delete removes previously allowed IP",
[{
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: (_) => { }
}, {
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: (_) => { }
}, {
    request: R => R
        .get(`/admin/delete?token=${ADMIN_TOKEN}&ip=${IPV4_ONE}&whitelist=GOODLIST`)
        .expect(303),
    logTester: (messages) => {
        if (messages[0].meta.action !== 'ADMIN_DELETE_IP') {
            throw new LogTestError("expected message not seen");
        }
    }
}, {
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(403),
    logTester: (_) => { }
}], 'debug');

await testcase("admin list cleanup removes previously allowed IP",
[{
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: (_) => { }
}, {
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: (_) => { }
}, {
    request: R => R
        .get(`/admin/delete?token=${ADMIN_TOKEN}&ip=all&whitelist=GOODLIST`)
        .expect(303),
    logTester: (messages) => {
        if (messages[0].meta.action !== 'ADMIN_DELETE_WHITELIST') {
            throw new LogTestError("expected message not seen");
        }
    }
}, {
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(403),
    logTester: (_) => { }
}], 'debug');

await testcase("private IP passes both allow and deny geoip",
[{
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', '<MOCKED>')
        .set('x-nipw-geoip-allow', 'DE')
        .set('x-nipw-geoip-deny', 'FR')
        .expect(200),
    mocks: [
        {
            target: FACTORIES,
            prop: 'isPrivateIP',
            mock: sinon.fake.returns(true),
        },
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('Forwarded IP is private, skips country check.')) {
            throw new LogTestError("expected message not seen");
        }
    },
}], 'debug');

await testcase("non-private IP fails allow geoip if unresolved country",
[{
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', '<MOCKED>')
        .set('x-nipw-geoip-allow', 'DE')
        .set('x-nipw-geoip-deny', 'FR')
        .expect(403),
    mocks: [
        {
            target: FACTORIES,
            prop: 'isPrivateIP',
            mock: sinon.fake.returns(false),
        },
        {
            target: FACTORIES.geoIP,
            prop: 'get',
            mock: sinon.fake.returns({}),
        }
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('Did not match any allowed countries.')
            || messages[0].meta.bad_reject !== true
        ) {
            throw new LogTestError("expected message not seen");
        }
    },
}], 'debug');

await testcase("non-private IP passes deny geoip if unresolved country",
[{
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', '<MOCKED>')
        .set('x-nipw-geoip-deny', 'FR')
        .expect(200),
    mocks: [
        {
            target: FACTORIES,
            prop: 'isPrivateIP',
            mock: sinon.fake.returns(false),
        },
        {
            target: FACTORIES.geoIP,
            prop: 'get',
            mock: sinon.fake.returns({}),
        }
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('Could not determine country, cannot deny.')) {
            throw new LogTestError("expected message not seen");
        }
    },
}], 'debug');

await testcase("non-private IP fails allow geoip if country not allowed",
[{
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', '<MOCKED>')
        .set('x-nipw-geoip-allow', 'DE')
        .set('x-nipw-geoip-deny', 'FR')
        .expect(403),
    mocks: [
        {
            target: FACTORIES,
            prop: 'isPrivateIP',
            mock: sinon.fake.returns(false),
        },
        {
            target: FACTORIES.geoIP,
            prop: 'get',
            mock: sinon.fake.returns({country: {iso_code: 'UK'}}),
        }
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('Did not match any allowed countries.')
            || messages[0].meta.forwarded_ip_country != 'UK'
        ) {
            throw new LogTestError("expected message not seen");
        }
    },
}], 'debug');

await testcase("non-private IP passes allow geoip if country is allowed",
[{
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', '<MOCKED>')
        .set('x-nipw-geoip-allow', 'DE')
        .set('x-nipw-geoip-deny', 'FR')
        .expect(200),
    mocks: [
        {
            target: FACTORIES,
            prop: 'isPrivateIP',
            mock: sinon.fake.returns(false),
        },
        {
            target: FACTORIES.geoIP,
            prop: 'get',
            mock: sinon.fake.returns({country: {iso_code: 'DE'}}),
        }
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('IP matched allowed country DE.')
            || messages[0].meta.forwarded_ip_country != 'DE'
        ) {
            throw new LogTestError("expected message not seen");
        }
    },
}], 'debug');

await testcase("non-private IP fails deny geoip if country is denied",
[{
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', '<MOCKED>')
        .set('x-nipw-geoip-deny', 'FR')
        .expect(403),
    mocks: [
        {
            target: FACTORIES,
            prop: 'isPrivateIP',
            mock: sinon.fake.returns(false),
        },
        {
            target: FACTORIES.geoIP,
            prop: 'get',
            mock: sinon.fake.returns({country: {iso_code: 'FR'}}),
        }
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('IP matched denied country FR.')
            || messages[0].meta.forwarded_ip_country != 'FR'
            || messages[0].meta.bad_reject !== true
        ) {
            throw new LogTestError("expected message not seen");
        }
    },
}], 'debug');

await testcase("non-private IP passes deny geoip if country not denied",
[{
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', '<MOCKED>')
        .set('x-nipw-geoip-deny', 'FR')
        .expect(200),
    mocks: [
        {
            target: FACTORIES,
            prop: 'isPrivateIP',
            mock: sinon.fake.returns(false),
        },
        {
            target: FACTORIES.geoIP,
            prop: 'get',
            mock: sinon.fake.returns({country: {iso_code: 'DE'}}),
        }
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('IP did not match any denied country.')
            || messages[0].meta.forwarded_ip_country != 'DE'
        ) {
            throw new LogTestError("expected message not seen");
        }
    },
}], 'debug');


// non-private IP passes geoip with country both allowed and denied
await testcase("non-private IP passes geoip if same country both allowed and denied",
[{
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', '<MOCKED>')
        .set('x-nipw-geoip-allow', 'DE')
        .set('x-nipw-geoip-deny', 'DE')
        .expect(200),
    mocks: [
        {
            target: FACTORIES,
            prop: 'isPrivateIP',
            mock: sinon.fake.returns(false),
        },
        {
            target: FACTORIES.geoIP,
            prop: 'get',
            mock: sinon.fake.returns({country: {iso_code: 'DE'}}),
        }
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('IP matched allowed country DE.')
            || messages[0].meta.forwarded_ip_country != 'DE'
        ) {
            throw new LogTestError("expected message not seen");
        }
    },
}], 'debug');

await testcase("whitelist entry expires after fixed timeout",
[{
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-fixed-timeout', '1m')
        .set('x-nipw-sliding-timeout', '6h')
        .expect(200),
    mocks: [
        {
            target: FACTORIES,
            prop: 'date',
            mock: sinon.fake.returns({
                getTime: sinon.fake.returns(0),
                getTimezoneOffset: () => 0,
                toISOString: () => "",
            }),
        },
    ],
    logTester: _ => { },
}, {
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-fixed-timeout', '1m')
        .set('x-nipw-sliding-timeout', '6h')
        .expect(200),
    mocks: [
        {
            target: FACTORIES,
            prop: 'date',
            mock: sinon.fake.returns({
                getTime: sinon.fake.returns(30*1e3),
                getTimezoneOffset: () => 0,
                toISOString: () => "",
            }),
        },
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('IP found in whitelist.')) {
            throw new LogTestError("expected message not seen");
        }
    },
}, {
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-fixed-timeout', '1m')
        .set('x-nipw-sliding-timeout', '6h')
        .expect(403),
    mocks: [
        {
            target: FACTORIES,
            prop: 'date',
            mock: sinon.fake.returns({
                getTime: sinon.fake.returns(61*1e3),
                getTimezoneOffset: () => 0,
                toISOString: () => "",
            }),
        },
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('1 expired key(s) deleted from whitelist.')
            || !messages[0].msg.includes('IP not found in whitelist.')
        ) {
            throw new LogTestError("expected message not seen");
        }
    },
}], 'debug');

await testcase("whitelist entry expires after sliding timeout",
[{
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-fixed-timeout', '6h')
        .set('x-nipw-sliding-timeout', '1m')
        .expect(200),
    mocks: [
        {
            target: FACTORIES,
            prop: 'date',
            mock: sinon.fake.returns({
                getTime: sinon.fake.returns(0),
                getTimezoneOffset: () => 0,
                toISOString: () => "",
            }),
        },
    ],
    logTester: _ => { },
}, {
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-fixed-timeout', '6h')
        .set('x-nipw-sliding-timeout', '1m')
        .expect(200),
    mocks: [
        {
            target: FACTORIES,
            prop: 'date',
            mock: sinon.fake.returns({
                getTime: sinon.fake.returns(1e3 * 30), // first test at 30s < 1m, slide passes and gets updated at 30s
                getTimezoneOffset: () => 0,
                toISOString: () => "",
            }),
        },
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('IP found in whitelist.')) {
            throw new LogTestError("expected message not seen");
        }
    },
}, {
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-fixed-timeout', '6h')
        .set('x-nipw-sliding-timeout', '1m')
        .expect(200),
    mocks: [
        {
            target: FACTORIES,
            prop: 'date',
            mock: sinon.fake.returns({
                getTime: sinon.fake.returns(1e3 * (30 + 59)), // passes, last update now at 89
                getTimezoneOffset: () => 0,
                toISOString: () => "",
            }),
        },
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('IP found in whitelist.')) {
            throw new LogTestError("expected message not seen");
        }
    },
}, {
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-fixed-timeout', '6h')
        .set('x-nipw-sliding-timeout', '1m')
        .expect(403),
    mocks: [
        {
            target: FACTORIES,
            prop: 'date',
            mock: sinon.fake.returns({
                getTime: sinon.fake.returns(1e3 * (30 + 59 + 61)), // fails because more than 1m passed
                getTimezoneOffset: () => 0,
                toISOString: () => "",
            }),
        },
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('1 expired key(s) deleted from whitelist.')
            || !messages[0].msg.includes('IP not found in whitelist.')
        ) {
            throw new LogTestError("expected message not seen");
        }
    },
}], 'debug');

await testcase("request with good TOTP gets allowed and whitelisted",
[{
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', '/?:123456')
        .set('x-nipw-totp', '<MOCKED>')
        .expect(200),
    mocks: [
        {
            target: FACTORIES,
            prop: 'calculateTOTP',
            mock: sinon.fake.returns('123456'),
        },
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('TOTP matched secret #0.')
            || messages[0].meta.orig_uri !== '/?:[REDACTED]'
        ) {
            throw new LogTestError("expected message not seen");
        }
    },
}, {
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', '/')
        .set('x-nipw-totp', '<MOCKED>')
        .expect(200),
    logTester: _ => { },
}], 'debug');

await testcase("request with bad TOTP gets denied",
[{
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', '/?:000000')
        .set('x-nipw-totp', '<MOCKED>')
        .expect(403),
    mocks: [
        {
            target: FACTORIES,
            prop: 'calculateTOTP',
            mock: sinon.fake.returns('123456'),
        },
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('No TOTP secrets matched.')
            || messages[0].meta.bad_reject !== true
        ) {
            throw new LogTestError("expected message not seen");
        }
    },
}], 'debug');

await testcase("request that matches both key and TOTP gets whitelisted",
[{
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-totp', '<MOCKED>')
        .set('x-nipw-key', 'GOODKEY')
        .set('x-original-uri', '/?GOODKEY:123456')
        .expect(200),
    mocks: [
        {
            target: FACTORIES,
            prop: 'calculateTOTP',
            mock: sinon.fake.returns('123456'),
        },
    ],
    logTester: messages => {
        if (!messages[0].msg.includes('TOTP matched secret #0.')
            || !messages[0].msg.includes('Matched key #0.')
            || messages[0].meta.orig_uri !== '/?[REDACTED]:[REDACTED]'
        ) {
            throw new LogTestError("expected message not seen");
        }
    },
}, {
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', '/')
        .set('x-nipw-totp', '<MOCKED>')
        .set('x-nipw-key', 'GOODKEY')
        .expect(200),
    logTester: _ => { },
}], 'debug');

await testcase("if both key and TOTP are required, only giving key is not enough",
[
    R => R
        .get('/verify')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-totp', '<MOCKED>')
        .set('x-nipw-key', 'GOODKEY')
        .set('x-original-uri', '/?GOODKEY')
        .expect(403),
]);

await testcase("if both key and TOTP are required, only giving TOTP is not enough",
[{
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-totp', '<MOCKED>')
        .set('x-nipw-key', 'GOODKEY')
        .set('x-original-uri', '/?:123456')
        .expect(403),
    mocks: [
        {
            target: FACTORIES,
            prop: 'calculateTOTP',
            mock: sinon.fake.returns('123456'),
        },
    ],
}]);

//FIXME: test successful actions
//TEST_APPROVE`, `VERIFY_ALLOWED`, `VERIFY_EXCLUDED`, `VERIFY_WHITELISTED`, `VERIFY_LOGOUT`, `ADMIN_STATUS`, `ADMIN_DELETE_IP`, `ADMIN_DELETE_WHITELIST
//FIXME: bad reject for logout when no ip found
