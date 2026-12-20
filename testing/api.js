import FACTORIES from '../lib/factories.js';
import supertest from 'supertest';
import * as sinon from "sinon";
import supportsColor from 'supports-color';

const OUTPUT_LOGS = false;
const ADMIN_TOKEN = 'random01234';
const PASS_COLOR = supportsColor.stdout ? '\x1b[1m\x1b[32mPASS\x1b[0m' : 'PASS';
const FAIL_COLOR = supportsColor.stdout ? '\x1b[1m\x1b[31mFAIL\x1b[0m' : 'FAIL';
const KEY_LIST_ONE = ['GoodKey1', 'GoodKey2', 'GoodKey3'];
const KEY_LIST_TWO = ['DifferentKeyA', 'DifferentKeyB'];
const BAD_KEY = 'BadKey';
const IPV4_ONE = '1.2.3.4';
const IPV4_TWO = '5.6.7.8';

const actionIs = actionName => L => L[0].meta.action === actionName;
const actionIsNot = actionName => L => L[0].meta.action !== actionName;
const actionIsNotSet = L => !L[0].meta.hasOwnProperty('action');
const isBadReject = L => L[0].meta.bad_reject === true && actionIsNotSet(L);
const isNotBadReject = L => !L[0].meta.hasOwnProperty('bad_reject');
const msgIncludes = msg => L => L[0].msg.includes(msg);
const origUriIs = uri => L => L[0].meta.orig_uri === uri;
const countryIs = country => L => L[0].meta.forwarded_ip_country === country;

class LogTestError extends Error { }

class ConsoleCapture {
    entries = [];
    verbose = false;
    constructor(verbose) {
        this.verbose = !!verbose;
    }
    log(...args) {
        try {
            if (this.verbose) {
                console.log(...args);
            }
            const json = JSON.parse(args[0]);
            this.entries.push(json);
        } catch (isNotJsonError) {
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

const prepareTestApp = (logLevel) => supertest(
    FACTORIES.app(
        logLevel,
        ['debug', 'info', 'notice', 'warn', 'error', 'crit'],
        ADMIN_TOKEN
    ).__server
);

async function testcase(description, tests, verbose) {
    const R = prepareTestApp(verbose || tests.find(T => T?.logTester?.length > 0) ? 'debug' : 'crit');
    for (let i = 0; i < tests.length; i++) {
        try {
            const isLast = !(i < tests.length - 1);
            const T = tests[i];
            let extra = '';
            const CC = new ConsoleCapture(OUTPUT_LOGS || verbose);
            sinon.replace(FACTORIES, 'console', CC);
            if ('function' === typeof (T)) {
                await T(R);
            } else {
                if (T.mocks) {
                    extra = extra + 'M';
                    T.mocks.map((M) => sinon.replace(M.target, M.prop, M.mock));
                }
                await T.request(R);
                if (T.logTester && T.logTester.length > 0) {
                    extra = extra + 'L';
                    for (let j = 0; j < T.logTester.length; j++) {
                        if (!T.logTester[j](CC.getEntries())) {
                            throw new LogTestError(`failed log test #${j + 1}`);
                        }
                    }
                }
            }
            if (isLast) {
                console.log(`${description} [${PASS_COLOR}#${i + 1}/${tests.length}${extra ? '+' + extra : ''}]`);
            }
            sinon.restore();
        } catch (err) {
            sinon.restore();
            console.log(`${description} [${FAIL_COLOR}@${i + 1}/${tests.length}${err instanceof LogTestError ? '@log': ''}]: ${err.message}`)
            break;
        }
    }
}

await testcase("invalid URL // gets 500",
[{
    request: R => R
        .get('//')
        .expect(500, "FATAL ERROR")
}]);

await testcase("explicit approve gets 200",
[{
    request: R => R
        .get('/approve')
        .expect(200, "APPROVED"),
    logTester: [
        actionIs('TEST_APPROVE'),
    ]
}]);

await testcase("explicit reject gets 403",
[{
    request: R => R
        .get('/reject')
        .expect(403, "REJECTED")
}]);

await testcase("root path gets 404",
[{
    request: R => R
        .get('/')
        .expect(404, "NOT FOUND")
}]);

await testcase("random path gets 404",
[{
    request: R => R
        .get('/' + (Math.random() + 1).toString(36).substring(7))
        .expect(404, "NOT FOUND")
}]);

await testcase("POST method gets 405",
[{
    request: R => R
        .post('/')
        .expect(405, "METHOD NOT ALLOWED")
}]);

await testcase("request without any config gets allowed",
[{
    request: R => R
        .get('/verify')
        .expect(200),
    logTester: [
        actionIs('VERIFY_ALLOW'),
    ],
}]);

await testcase("legacy netmask-allow header denies good requests",
[{
    request: R => R
        .get('/verify')
        .set('x-nipw-netmask-allow', '')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-nipw-key', KEY_LIST_ONE)
        .expect(403),
}]);

await testcase("legacy netmask-deny header denies good requests",
[{
    request: R => R
        .get('/verify')
        .set('x-nipw-netmask-deny', '')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-nipw-key', KEY_LIST_ONE)
        .expect(403),
    logTester: [
        actionIsNot('VERIFY_MATCH'),
    ]
}]);

await testcase("request with good key gets allowed",
[{
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-nipw-key', KEY_LIST_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_MATCH'),
    ]
}]);

await testcase("request with bad key gets denied",
[{
    request: R => R
        .get('/verify')
        .set('x-original-uri', `/?${BAD_KEY}`)
        .set('x-nipw-key', KEY_LIST_ONE)
        .expect(403),
    logTester: [
        isBadReject,
    ],
}]);

await testcase('same IP after good key gets allowed (whitelisted)',
[{
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-nipw-key', KEY_LIST_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_MATCH'),
    ]
}, {
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', '/')
        .set('x-nipw-key', KEY_LIST_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_WHITELIST'),
    ]
}]);

await testcase("IP exclusion lets you in with a bad key",
[{
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${BAD_KEY}`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-ip-exclude', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_EXCLUDE'),
    ],
}]);

await testcase("IP exclusion lets you in without a key",
[{
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', '/')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-ip-exclude', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_EXCLUDE'),
    ],
}]);

await testcase("IP exclusion lets you in with a good key",
[{
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-ip-exclude', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_EXCLUDE'),
    ],
}]);

await testcase("IP exclusion does not whitelist the IP",
[{
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${BAD_KEY}`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-ip-exclude', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIsNot('VERIFY_MATCH'),
        actionIs('VERIFY_EXCLUDE'),
    ],
}, {
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(403),
    logTester: [
        isBadReject,
    ]
}]);

await testcase("key isolation is on by default",
[{
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_MATCH'),
    ],
}, {
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_TWO)
        .expect(403),
    logTester: [
        isNotBadReject,
        actionIsNot('VERIFY_MATCH'),
    ],
}]);

await testcase("key isolation disabled allows key reuse",
[{
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-key-isolation', 'disabled')
        .expect(200),
    logTester: [
        actionIs('VERIFY_MATCH'),
    ],
}, {
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_TWO)
        .set('x-nipw-key-isolation', 'disabled')
        .expect(200),
    logTester: [
        actionIs('VERIFY_MATCH'),
    ],
}]);

await testcase("IP whitelisted in one list doesn't allow access to another list",
[{
    request: R => R
        .get('/verify?OneList')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_MATCH'),
    ]
}, {
    request: R => R
        .get('/verify?OneList')
            .set('x-forwarded-for', IPV4_ONE)
            .set('x-original-uri', '/')
            .set('x-nipw-key', KEY_LIST_ONE)
            .expect(200),
    logTester: [
        actionIs('VERIFY_WHITELIST'),
    ]
}, {
    request: R => R
        .get('/verify?AnotherList')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', '/')
        .set('x-nipw-key', KEY_LIST_ONE)
        .expect(403),
    logTester: [
        isBadReject
    ]
}]);

await testcase("once whitelisted, IP passes even with bad key",
[{
    request: R => R
        .get('/verify?SameList')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_MATCH'),
    ]
}, {
    request: R => R
        .get('/verify?SameList')
        .set('x-nipw-key', KEY_LIST_TWO)
        .set('x-original-uri', `/?${BAD_KEY}`)
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', '/')
        .expect(200),
    logTester: [
        actionIs('VERIFY_WHITELIST'),
    ]
}]);

await testcase("logout denies and removes previously allowed IP",
[{
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_MATCH'),
    ]
}, {
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_WHITELIST'),
    ]
}, {
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', '/?LOGOUT')
        .set('x-forwarded-for', IPV4_ONE)
        .expect(403),
    logTester: [
        isNotBadReject,
        actionIs('VERIFY_LOGOUT')
    ]
}, {
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(403),
    logTester: [
        isBadReject,
    ]
}]);

await testcase("logout for non-whitelisted IP is a bad reject",
[{
    request: R => R
        .get('/verify')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', '/?LOGOUT')
        .set('x-forwarded-for', IPV4_ONE)
        .expect(403),
    logTester: [
        isBadReject,
    ]
}]);

await testcase("admin status page works",
[{
    request: R => R
        .get('/admin/whitelist')
        .expect(200)
}]);

await testcase("admin delete without token is forbidden",
[{
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_MATCH'),
    ]
}, {
    request: R => R
        .get(`/admin/delete?ip=${IPV4_ONE}&whitelist=GOODLIST`)
        .expect(403, 'CSRF ATTEMPT'),
}]);

await testcase("admin delete with bad token fails",
[{
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_MATCH'),
    ]
}, {
    request: R => R
        .get(`/admin/delete?token=BADTOKEN&ip=${IPV4_ONE}&whitelist=GOODLIST`)
        .expect(403, 'CSRF ATTEMPT'),
}]);

await testcase("admin delete with invalid whitelist cannot work",
[{
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_MATCH'),
    ]
}, {
    request: R => R
        .get(`/admin/delete?token=${ADMIN_TOKEN}&ip=${IPV4_ONE}&whitelist=BADLIST`)
        .expect(400, 'NO SUCH WHITELIST'),
}]);

await testcase("admin delete without ip makes no sense",
[{
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_MATCH'),
    ]
}, {
    request: R => R
        .get(`/admin/delete?token=${ADMIN_TOKEN}&whitelist=GOODLIST`)
        .expect(400, 'IP REQUIRED'),
}]);

await testcase("admin IP delete removes previously allowed IP",
[{
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_MATCH'),
    ]
}, {
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_WHITELIST'),
    ]
}, {
    request: R => R
        .get(`/admin/delete?token=${ADMIN_TOKEN}&ip=${IPV4_ONE}&whitelist=GOODLIST`)
        .expect(303),
    logTester: [
        actionIs('ADMIN_DELETE_IP'),
    ]
}, {
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(403),
    logTester: [
        isBadReject,
    ]
}]);

await testcase("admin list cleanup removes previously allowed IP",
[{
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-original-uri', `/?${KEY_LIST_ONE[0]}`)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_MATCH'),
    ]
}, {
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(200),
    logTester: [
        actionIs('VERIFY_WHITELIST'),
    ]
}, {
    request: R => R
        .get(`/admin/delete?token=${ADMIN_TOKEN}&ip=all&whitelist=GOODLIST`)
        .expect(303),
    logTester: [
        actionIs('ADMIN_DELETE_WHITELIST'),
    ]
}, {
    request: R => R
        .get('/verify?GOODLIST')
        .set('x-nipw-key', KEY_LIST_ONE)
        .set('x-forwarded-for', IPV4_ONE)
        .expect(403),
    logTester: [
        isBadReject,
    ]
}]);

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
    logTester: [
        actionIs('VERIFY_ALLOW'),
        msgIncludes('Forwarded IP is private, skips country check.'),
    ],
}]);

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
    logTester: [
        msgIncludes('Did not match any allowed countries.'),
        isBadReject,
    ]
}]);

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
    logTester: [
        actionIs('VERIFY_ALLOW'),
        msgIncludes('Could not determine country, cannot deny.')
    ]
}]);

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
    logTester: [
        msgIncludes('Did not match any allowed countries.'),
        countryIs('UK'),
        isBadReject,
    ]
}]);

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
    logTester: [
        actionIs('VERIFY_ALLOW'),
        msgIncludes('IP matched allowed country DE.'),
        countryIs('DE'),
    ],
}]);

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
    logTester: [
        msgIncludes('IP matched denied country FR.'),
        countryIs('FR'),
        isBadReject,
    ],
}]);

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
    logTester: [
        actionIs('VERIFY_ALLOW'),
        msgIncludes('IP did not match any denied country.'),
        countryIs('DE'),
    ],
}]);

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
    logTester: [
        actionIs('VERIFY_ALLOW'),
        msgIncludes('IP matched allowed country DE.'),
        countryIs('DE'),
    ],
}]);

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
    logTester: [
        actionIs('VERIFY_MATCH'),
    ]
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
    logTester: [
        actionIs('VERIFY_WHITELIST'),
    ]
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
                getTime: sinon.fake.returns(61*1e3), // 1 second past fixed timeout
                getTimezoneOffset: () => 0,
                toISOString: () => "",
            }),
        },
    ],
    logTester: [
        msgIncludes('1 expired key(s) deleted from whitelist.'),
        msgIncludes('IP not found in whitelist.'),
        isBadReject,
    ],
}]);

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
                // set reference start time at 0
                getTime: sinon.fake.returns(0),
                getTimezoneOffset: () => 0,
                toISOString: () => "",
            }),
        },
    ],
    logTester: [
        actionIs('VERIFY_MATCH'),
    ]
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
                // rel time = 30s < 1m, sliding timeout passes, last updated is now 30
                getTime: sinon.fake.returns(1e3 * 30),
                getTimezoneOffset: () => 0,
                toISOString: () => "",
            }),
        },
    ],
    logTester: [
        actionIs('VERIFY_WHITELIST'),
    ]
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
                // rel time = 59s < 1m, sliding timeout passes again, last update is now 89
                getTime: sinon.fake.returns(1e3 * (30 + 59)),
                getTimezoneOffset: () => 0,
                toISOString: () => "",
            }),
        },
    ],
    logTester: [
        actionIs('VERIFY_WHITELIST'),
    ]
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
                // rel time = 61s > 1m, sliding timeout fails
                getTime: sinon.fake.returns(1e3 * (30 + 59 + 61)),
                getTimezoneOffset: () => 0,
                toISOString: () => "",
            }),
        },
    ],
    logTester: [
        msgIncludes('1 expired key(s) deleted from whitelist.'),
        msgIncludes('IP not found in whitelist.'),
        isBadReject,
    ],
}]);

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
    logTester: [
        msgIncludes('TOTP matched secret #0.'),
        origUriIs('/?:[REDACTED]'),
        actionIs('VERIFY_MATCH'),
    ],
}, {
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', '/')
        .set('x-nipw-totp', '<MOCKED>')
        .expect(200),
    logTester: [
        actionIs('VERIFY_WHITELIST'),
    ]
}]);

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
    logTester: [
        msgIncludes('No TOTP secrets matched.'),
        origUriIs('/?:[REDACTED]'),
        isBadReject,
    ],
}]);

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
    logTester: [
        actionIs('VERIFY_MATCH'),
        msgIncludes('TOTP matched secret #0.'),
        msgIncludes('Matched key #0.'),
        origUriIs('/?[REDACTED]:[REDACTED]'),
    ],
}, {
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-original-uri', '/')
        .set('x-nipw-totp', '<MOCKED>')
        .set('x-nipw-key', 'GOODKEY')
        .expect(200),
    logTester: [
        actionIs('VERIFY_WHITELIST'),
    ]
}]);

await testcase("if both key and TOTP required only key is not enough",
[{
    request: R => R
        .get('/verify')
        .set('x-forwarded-for', IPV4_ONE)
        .set('x-nipw-totp', '<MOCKED>')
        .set('x-nipw-key', 'GOODKEY')
        .set('x-original-uri', '/?GOODKEY')
        .expect(403),
    logTester: [
        isBadReject,
    ]
}]);

await testcase("if both key and TOTP required only TOTP is not enough",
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
    logTester: [
        isBadReject,
    ]
}]);
