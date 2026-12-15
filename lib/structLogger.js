export default function StructLogger(logLevelName, definedLevels, makeLogTimestamp, console) {
    let __elevateNextFlushToRank = NaN;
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
    const __logLevelName = __logLevelMap.has(logLevelName) ? logLevelName : 'info';
    const __logLevelRank = __logLevelMap.get(__logLevelName);

    const __scrubberFunc = str => __scrubStrings.reduce(
        (tmp, scrubPattern) => tmp.replaceAll(scrubPattern, '[REDACTED]'),
        str
    );

    const __output = (levelName, messages) => {
        const output = {
            ts: makeLogTimestamp(),
            level: levelName,
        };
        if (__metadata.size > 0) {
            output.meta = Object.fromEntries(__metadata);
        }
        if (messages.length > 0) {
            output.msg = messages;
        }
        console.log(JSON.stringify(output));
    };

    this.getLogLevel = () => __logLevelName;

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

    const getLevelName = (searchRank) => {
        for (const [name, rank] of __logLevelMap) {
            if (searchRank === rank) {
                return name;
            }
        }
    }

    const __flush = function (levelName, ...messages) {
        const computedRank = Math.max(
            __logLevelMap.get(levelName),
            isNaN(__elevateNextFlushToRank) ? 0 : __elevateNextFlushToRank,
        );

        // if either the requested or the elevated rank meet or exceed the output rank
        if (computedRank >= __logLevelRank) {
            this.queue(...messages);
            __output(getLevelName(computedRank), __messages.flat());
        }
        __messages.length = 0;
        __elevateNextFlushToRank = NaN;
    }

    // decorate with methods named after log levels
    for (const [levelName, _] of __logLevelMap) {
        this[levelName] = function (...messages) {
            __flush.apply(this, [levelName, ...messages]);
        }
    }
}
