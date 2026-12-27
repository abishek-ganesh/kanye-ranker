// Checks one line of a taste card against the fan's list: shares ("half your list is Graduation"),
// song counts ("three Graduation songs"), ranks ("Stronger at #4"), which song came last and how many
// albums are missing. A line that fails is left off the card.
//
// It is a safety net behind the prompt, so it must never drop a true line: it judges a number only
// when it sits right beside the album or song it is about, and passes everything it cannot read.
// The first version judged whole sentences and dropped 16 true lines in 48 real cards.
const catalog = require('../../data/songs.json');

const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const ORDINALS = { third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const NUMBER = `\\d+|${Object.keys(NUMBERS).slice(1).join('|')}`;
const toNumber = text => NUMBERS[text.toLowerCase()] ?? ORDINALS[text.toLowerCase()] ?? Number(text);

// Short names fans use. "ye", a bare "Pablo" and a bare "Fantasy" are left out: one is also his name, the others are in song titles
const ALIASES = { cd: ['College Dropout'], '808s': ['808s'], mbdtf: ['MBDTF', 'Dark Twisted Fantasy'], tlop: ['Life of Pablo', 'TLOP'] };

// Names are swapped for marks before any number is read, so a digit inside a title ("Bound 2",
// "Donda 2") is never a count. A mark is § + a kind (A album, E era, R ranked song, B bottom pick)
// + a letter + §; other song titles become a bare §
const MARK = '§';
const mark = (kind, index) => `${MARK}${kind}${String.fromCharCode(97 + index)}${MARK}`;
// A name as a whole phrase, case sensitive: "POWER" the song is not "power" the word
const phrase = name => new RegExp(`(?<![\\w${MARK}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w${MARK}])`, 'g');
const longestFirst = (a, b) => b.name.length - a.name.length;

const ALBUM_NAMES = catalog.albums
    .flatMap((album, index) => [album.name, ...(ALIASES[album.id] || [])].map(name => ({ name, mark: mark('A', index) })))
    .filter(entry => entry.name.length > 3)
    .sort(longestFirst);
const OTHER_TITLES = catalog.songs.map(song => ({ name: song.title, mark: MARK }));

const HALF = /\bhalf\b/i;
const MOST = /\bmost of (your|the|this|that|these|my)\b|\bmajority\b/i;
const ALL = new RegExp(`\\b(whole|entire) (list|top (${NUMBER})|ranking) (is|was)\\b|\\bnothing but\\b|\\ball (${NUMBER}) (songs|picks|tracks|spots|slots) (are|were)\\b`, 'i');
const ABOUT_THE_LIST = new RegExp(`\\b(list|top (${NUMBER})|picks?|ranking|songs|tracks)\\b`, 'i');
const PERCENT = /(\d+)\s?(?:%|percent\b)/gi;

const SUBJECT = `${MARK}(?<subject>[AE][a-z])${MARK}`;
const NOUN = '(?:songs?|tracks?|picks?|spots?|slots?|cuts?)';
const COUNTS = [
    // "three Graduation songs"
    new RegExp(`\\b(?<number>${NUMBER})\\s+${SUBJECT}\\s+${NOUN}\\b`, 'gi'),
    // "two songs from Graduation", "3 tracks off Graduation"
    new RegExp(`\\b(?<number>${NUMBER})\\s+${NOUN}\\s+(?:from|off|of|on)\\s+(?:the\\s+)?${SUBJECT}`, 'gi'),
    // "gave Graduation two spots", "Graduation gets two songs"
    new RegExp(`${SUBJECT}\\s+(?:\\S+\\s+){0,2}?(?<number>${NUMBER})\\s+${NOUN}\\b`, 'gi')
];
// "Stronger at #4", "POWER third", "Heartless came in 4th", "ranked Gone #5"
const RANK = new RegExp(`${MARK}(?<song>R[a-z])${MARK}\\s+(?:(?:is|was|sat|sits|sitting|finished|came in|came|landed)\\s+)?(?:(?:at|in at|down at|up at)\\s+)?(?:#\\s?(?<hash>\\d+)|number (?<word>\\d+|one|${NUMBER})|(?<digits>\\d+)(?:st|nd|rd|th)|(?<ordinal>${Object.keys(ORDINALS).join('|')}))\\b`, 'gi');
// A "#1" in a sentence about the charts is a chart position
const CHARTS = /\bHot 100\b|\bBillboard\b|\bcharts?\b/i;
// "Gold Digger last", "Mercy is dead last"; not "second to last" or "last year"
const LAST = new RegExp(`${MARK}(?<song>B[a-z])${MARK}\\s+(?:(?:is|was|came in|came|finished|sits|sat|went)\\s+)?(?:dead[ -])?last\\b(?! (?:time|year|week|night|album|song|word|chance))`, 'gi');
// "ten albums missing", "left out nine albums": the number sits right beside the albums and the leaving out
const ALBUMS_MISSING = [
    new RegExp(`\\b(${NUMBER})\\s+(?:whole |entire |other |of my )?albums\\s+(?:are |were |went |got )?(?:missing|left out|skipped|ignored|absent)\\b`, 'gi'),
    new RegExp(`\\b(?:left out|left|skipped|ignored|dropped|forgot)\\s+(${NUMBER})\\s+(?:whole |entire |other |of my )?albums\\b`, 'gi')
];

// Swaps the names in a sentence for marks. Returns the marked text and what each mark stands for
function read(sentence, facts) {
    let text = sentence;
    const named = new Map();
    const swap = entries => entries.forEach(entry => {
        const pattern = phrase(entry.name);
        if (!pattern.test(text)) return;
        if (entry.value) named.set(entry.mark.slice(1, -1), entry.value);
        text = text.replace(pattern, entry.mark);
    });
    // count: songs in the top list. low: songs among the near miss and the bottom picks
    swap(ALBUM_NAMES.map(entry => ({ ...entry, value: facts.albums[entry.mark.charCodeAt(2) - 97] })));
    swap(facts.eras.map((era, index) => ({ name: era.name, mark: mark('E', index), value: { count: era.count, low: 0 } })));
    swap([
        ...facts.ranks.map((song, index) => ({ name: song.title, mark: mark('R', index), value: song })),
        ...facts.lowest.map((title, index) => ({ name: title, mark: mark('B', index), value: title })),
        ...OTHER_TITLES
    ].sort(longestFirst));
    return { text, named };
}

function checkSentence(sentence, facts) {
    const { text, named } = read(sentence, facts);
    const { size } = facts;
    const of = kinds => [...named].filter(([key]) => kinds.includes(key[0])).map(([, value]) => value);

    // Shares: what the sentence names decides what "half" is half of
    const counts = of('AE').map(subject => subject.count);
    if (/\bhits?\b/i.test(text)) counts.push(facts.hits);
    if (/\bdeep cuts?\b/i.test(text)) counts.push(facts.deepCuts);
    const total = counts.reduce((sum, count) => sum + count, 0);
    // When it names nothing, any true count about the list will do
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

    // Song counts, each beside its album or era
    for (const pattern of COUNTS) {
        for (const { groups } of text.matchAll(pattern)) {
            const claimed = toNumber(groups.number);
            const { count, low } = named.get(groups.subject);
            // The list size itself is always true, and a bigger number is about something else: tracks on an album, songs he made
            if (claimed < size && ![count, low, count + low].includes(claimed)) return `a count of ${claimed} does not match the list`;
        }
    }

    const missing = facts.albums.filter(album => !album.count).length;
    for (const pattern of ALBUMS_MISSING) {
        for (const [, number] of text.matchAll(pattern)) {
            if (toNumber(number) !== missing) return `${toNumber(number)} albums missing does not match the list`;
        }
    }

    // Ranks, each beside its song. "Stronger and Flashing Lights at #1 and #2" gives #1 to the wrong one of the two, so any named song may hold the place
    const places = of('R').map(song => song.rank);
    for (const { groups } of CHARTS.test(text) ? [] : text.matchAll(RANK)) {
        const claimed = toNumber(groups.hash || groups.word || groups.digits || groups.ordinal);
        if (!places.includes(claimed)) return `rank ${claimed} does not match the list`;
    }

    // Of the bottom picks only the first is last. A group of them called "last" is fair; one of the others alone is not
    const [lowest] = facts.lowest;
    for (const { groups } of text.matchAll(LAST)) {
        if (named.get(groups.song) !== lowest && !of('B').includes(lowest)) return `${named.get(groups.song)} is not the song ranked last`;
    }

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
