export default function StructLogger(logLevelName, definedLevels, makeLogTimestamp, console) {
    const REDACTED = '[REDACTED]';
    let __elevateNextFlushToRank = NaN;
    let __bad_reject = NaN;
    let __status_code = NaN;
    let __logLevelName;
    let __logLevelRank;

    const __scrubStrings = [];
    const __messages = [];
    const __metadata = new Map();
    const __reservedMetaNames = new Map(
        ['ts', 'level', 'msg', 'meta']
            .map((keyword, _) => [keyword, true])
    );
    const __logLevelMap = new Map(
        definedLevels
            .map((name, rank) => [name, rank])
    );

    __setLogLevel(logLevelName, true);

    function __setLogLevel(newLevelName, fallback) {
        if (!__logLevelMap.has(newLevelName)) {
            if (fallback) {
                __logLevelName = __logLevelMap.keys().next().value;
            }
            else {
                return;
            }
        }
        else {
            __logLevelName = newLevelName;
        }
        __logLevelRank = __logLevelMap.get(__logLevelName);
    }

    const __scrubberFunc = str => __scrubStrings.reduce(
        (tmp, scrubPattern) => tmp.replaceAll(scrubPattern, REDACTED),
        str
    );

    const __getLevelName = (searchRank) => {
        for (const [name, rank] of __logLevelMap) {
            if (searchRank === rank) {
                return name;
            }
        }
    }

    const __output = (levelName, messages) => {
        const output = {
            ts: makeLogTimestamp(),
            level: levelName,
        };
        if (__metadata.size > 0) {
            output.meta = Object.fromEntries(__metadata);
        }
        if (!!__bad_reject) {
            output.meta = Object.assign({}, output.meta, {
                'bad_reject': true,
            });
            __bad_reject = NaN;
        }
        if (!!__status_code) {
            output.meta = Object.assign({}, output.meta, {
                'status_code': __status_code,
            });
            __status_code = NaN;
        }
        if (messages.length > 0) {
            output.msg = messages;
        }
        console.log(JSON.stringify(output));
    };

    const __flush = function (levelName, ...messages) {
        const computedRank = Math.max(
            __logLevelMap.get(levelName),
            isNaN(__elevateNextFlushToRank) ? 0 : __elevateNextFlushToRank,
        );

        // if either the requested or the elevated rank meet or exceed the output rank
        if (computedRank >= __logLevelRank) {
            this.queue(...messages);
            __output(__getLevelName(computedRank), __messages.flat());
        }
        __messages.length = 0;
        __elevateNextFlushToRank = NaN;
    }

    // PUBLIC API BELOW THIS LINE

    // decorate with methods named after log levels
    for (const [levelName, _] of __logLevelMap) {
        this[levelName] = function (...messages) {
            __flush.apply(this, [levelName, ...messages]);
        }
    }

    this.getLogLevel = () => __logLevelName;

    this.setLogLevel = newLevelName => __setLogLevel(newLevelName);

    this.addMeta = (name, value, scrub) => {
        if (!__reservedMetaNames.has(name)) {
            __metadata.set(name, !!scrub ? __scrubberFunc(value) : value);
        }
    }

    this.addScrubString = key => {
        if (key) __scrubStrings.push(key);
    }

    this.queue = function (...args) {
        __messages.push(
            args
            .map(val => String(val))
            .map(__scrubberFunc)
        );
    }

    this.elevate = function (elevationLevel) {
        if (__logLevelMap.has(elevationLevel)) {
            __elevateNextFlushToRank = __logLevelMap.get(elevationLevel);
        }
    }

    this.setBadReject = function () {
        __bad_reject = true;
    }

    this.setStatusCode = function (code) {
        __status_code = parseInt(code);
    }
}
