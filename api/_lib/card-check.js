// Checks one line of a taste card against the fan's list: shares ("half your list is Graduation"),
// song counts ("three Graduation songs"), ranks ("Stronger at #4"), which song came last and how many
// albums are missing. It reads only claims it can be sure of, so anything it cannot read passes; a
// line that fails is left off the card.
const catalog = require('../../data/songs.json');

const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const ORDINALS = { third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const COUNT_WORDS = 'two|three|four|five|six|seven|eight|nine|ten';

// Short names fans use. "ye" and a bare "Pablo" are left out: one is also his name, the other is in a song title
const ALIASES = { cd: ['College Dropout'], '808s': ['808s'], mbdtf: ['MBDTF', 'Dark Twisted Fantasy'], tlop: ['Life of Pablo', 'TLOP'] };

const longestFirst = (a, b) => b.name.length - a.name.length;
const ALBUM_NAMES = catalog.albums
    .flatMap(album => [album.name, ...(ALIASES[album.id] || [])].map(name => ({ id: album.id, name })))
    .filter(entry => entry.name.length > 3)
    .sort(longestFirst);
const SONG_TITLES = catalog.songs.map(song => ({ name: song.title })).sort(longestFirst);

const BLANK = '§';
// A name as a whole phrase, case sensitive: "POWER" the song is not "power" the word
const phrase = name => new RegExp(`(?<![\\w${BLANK}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\w)`, 'g');

const HALF = /\bhalf\b/i;
const MOST = /\bmost of (your|the|this|that|these|my)\b|\bmajority\b/i;
const ALL = new RegExp(`\\b(whole|entire) (list|top (${COUNT_WORDS}|\\d+)|ranking) (is|was)\\b|\\bnothing but\\b|\\ball (${COUNT_WORDS}|\\d+) (songs|picks|tracks|spots|slots) (are|were)\\b`, 'i');
const ABOUT_THE_LIST = new RegExp(`\\b(list|top (${COUNT_WORDS}|\\d+)|picks?|ranking|songs|tracks)\\b`, 'i');
const PERCENT = /(\d+)\s?(?:%|percent\b)/gi;
// "three Graduation songs", "2 tracks"; not "top 5 picks" or "#3 songs", which name a place and not a count
const COUNT = new RegExp(`(?<!top |bottom |#)\\b(\\d+|${COUNT_WORDS})\\s+(?:\\S+\\s+){0,2}?(songs?|tracks?|picks?|spots?|slots?|cuts?)\\b`, 'gi');
// "ten albums missing", "left out nine albums": the number sits right beside the albums and the leaving out
const ALBUMS_MISSING = [
    new RegExp(`\\b(\\d+|${COUNT_WORDS})\\s+(?:whole |entire |other |of my )?albums\\s+(?:are |were |went |got )?(?:missing|left out|skipped|ignored|absent)\\b`, 'gi'),
    new RegExp(`\\b(?:left out|left|skipped|ignored|dropped|forgot)\\s+(\\d+|${COUNT_WORDS})\\s+(?:whole |entire |other |of my )?albums\\b`, 'gi')
];
const DEAD_LAST = /\bdead last\b/i;
// "last" as a place in the ranking, not "at last" or "last year"
const LAST = /(?<!at )\blast\b(?! (time|year|week|night|album|song|word|one|chance))/i;
const RANKS = [
    /#\s?(\d+)/g,
    new RegExp(`\\bnumber (\\d+|one|${COUNT_WORDS})\\b`, 'gi'),
    /\b(\d+)(?:st|nd|rd|th)\b/g,
    new RegExp(`\\b(${Object.keys(ORDINALS).join('|')})\\b`, 'gi')
];

const toNumber = text => NUMBERS[text.toLowerCase()] ?? ORDINALS[text.toLowerCase()] ?? Number(text);

// What a sentence is about. Returns the sentence with album names and song titles blanked out, so a
// digit inside a title ("Bound 2", "Donda 2") is never read as a count, plus the subjects it names
function read(sentence, facts) {
    let text = sentence;
    const albums = new Map();
    ALBUM_NAMES.forEach(({ id, name }) => {
        const pattern = phrase(name);
        if (!pattern.test(text)) return;
        albums.set(id, facts.albums.find(album => album.id === id));
        text = text.replace(pattern, BLANK);
    });
    const eras = facts.eras.filter(era => {
        const pattern = phrase(era.name);
        if (!pattern.test(text)) return false;
        text = text.replace(pattern, BLANK);
        return true;
    });
    const titles = [...facts.ranks.map(song => ({ name: song.title })), ...SONG_TITLES].sort(longestFirst);
    titles.forEach(({ name }) => { text = text.replace(phrase(name), BLANK); });

    // Songs each named album or era has in the top list, and albums' songs just below it
    const named = [...albums.values(), ...eras.map(era => ({ count: era.count, low: 0 }))];
    const counts = named.map(subject => subject.count);
    if (/\bhits?\b/i.test(text)) counts.push(facts.hits);
    if (/\bdeep cuts?\b/i.test(text)) counts.push(facts.deepCuts);
    return { text, named, counts };
}

function checkSentence(sentence, facts) {
    const { text, named, counts } = read(sentence, facts);
    const { size } = facts;
    const total = counts.reduce((sum, count) => sum + count, 0);
    // Counts the sentence could mean when it names no album or era: any true count about the list
    const anywhere = [...facts.albums.map(album => album.count), ...facts.eras.map(era => era.count), facts.hits, facts.deepCuts].filter(Boolean);
    // True if the test holds for one of the named subjects, or for all of them together
    const holds = test => counts.some(test) || test(total);
    const nearHalf = count => Math.abs(2 * count - size) <= size / 5;

    if (HALF.test(text)) {
        if (counts.length ? !holds(nearHalf) : ABOUT_THE_LIST.test(text) && !anywhere.some(nearHalf)) return '"half" does not match the list';
    }
    if (counts.length && MOST.test(text) && !holds(count => 2 * count > size)) return '"most" does not match the list';
    if (counts.length && ALL.test(text) && !holds(count => count >= 0.8 * size)) return '"all" does not match the list';

    for (const [, digits] of text.matchAll(PERCENT)) {
        const percent = Number(digits);
        const pool = counts.length ? [...counts, total] : anywhere;
        if (percent < 100 && !pool.some(count => Math.round((100 * count) / size) === percent)) return `${percent}% does not match the list`;
    }

    // Only beside an album or era: "nine more picks" or "three songs I would have kept" could count anything
    for (const [, number] of named.length ? text.matchAll(COUNT) : []) {
        const claimed = toNumber(number);
        // The list size itself is always true, and a bigger number is about something else: tracks on an album, songs he made
        if (claimed >= size) continue;
        const pool = [...counts, total, ...named.flatMap(subject => [subject.low, subject.count + subject.low])];
        if (!pool.includes(claimed)) return `a count of ${claimed} does not match the list`;
    }

    const missing = facts.albums.filter(album => !album.count).length;
    for (const pattern of ALBUMS_MISSING) {
        for (const [, number] of text.matchAll(pattern)) {
            if (toNumber(number) !== missing) return `${toNumber(number)} albums missing does not match the list`;
        }
    }

    // Of the bottom picks only the first is last. A group of them called "last" is fair; one of the others alone is not
    const [lowest] = facts.lowest;
    const low = facts.lowest.filter(title => phrase(title).test(sentence));
    if (low.length && !low.includes(lowest) && (DEAD_LAST.test(text) || (low.length === 1 && LAST.test(text)))) return `${low[0]} is not the song ranked last`;

    const ranked = facts.ranks.filter(song => phrase(song.title).test(sentence));
    const places = RANKS.flatMap(pattern => [...text.matchAll(pattern)].map(match => toNumber(match[1])));
    if (ranked.length && places.length && !ranked.some(song => places.includes(song.rank))) return `rank ${places[0]} does not match the list`;

    return null;
}

// A short reason when the line states something about the list that is not true, otherwise null
function wrongClaim(line, facts) {
    for (const sentence of String(line).split(/(?<=[.!?])\s+/)) {
        const reason = checkSentence(sentence, facts);
        if (reason) return reason;
    }
    return null;
}

module.exports = { wrongClaim };
