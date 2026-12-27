/**
 * Tests for api/_lib/card-check.js: the check that drops a taste card line whose numbers, shares or
 * ranks do not match the fan's list. It only judges claims it can read for certain, so a line it
 * cannot read passes.
 *
 * @jest-environment node
 */

const { wrongClaim } = require('../../api/_lib/card-check.js');
const { validate, listFacts } = require('../../api/_lib/taste.js');
const catalog = require('../../data/songs.json');

function idOf(title) {
  const found = catalog.songs.filter(song => song.title === title);
  if (found.length !== 1) throw new Error(`Expected exactly one catalog song titled "${title}", found ${found.length}`);
  return found[0].id;
}

const factsFor = ({ top, missed = null, bottom = [] }) =>
  listFacts(validate({ tone: 'roast', top: top.map(idOf), missed: missed && idOf(missed), bottom: bottom.map(idOf) }));

// The list behind the bug report: 2 Graduation songs of 10, and half the list from the College Trilogy era
const TWO_GRAD = factsFor({
  top: ['Stronger', 'Flashing Lights', 'All Falls Down', 'Jesus Walks', 'Gold Digger', 'POWER', 'Bound 2', 'Father Stretch My Hands, Pt. 1', 'Praise God', 'Heartless'],
  missed: 'Niggas in Paris',
  bottom: ['Runaway', 'Violent Crimes', 'Feel the Love']
});

// 5 of 10 from My Beautiful Dark Twisted Fantasy
const HALF_MBDTF = factsFor({
  top: ['POWER', 'Runaway', 'Devil in a New Dress', 'Monster', 'Gorgeous', 'Stronger', 'Ghost Town', 'Hurricane', 'Carnival', 'Otis'],
  missed: 'Black Skinhead',
  bottom: ['Gold Digger', 'Follow God', 'Heartless']
});

// A short session: 3 of 6 from Graduation
const SHORT = factsFor({ top: ["Can't Tell Me Nothing", 'I Wonder', 'Homecoming', 'Ultralight Beam', 'Runaway', "Heard 'Em Say"], bottom: ['Fade', 'Carnival'] });

// One song from each of ten albums, so seven of the 17 albums are missing; Stronger is ranked last
const SPREAD = factsFor({
  top: ['Street Lights', 'Hold My Liquor', 'Saint Pablo', 'Spaceship', 'Gone', 'Big Brother', 'Reborn', 'Come to Life', 'Preacher Man', 'Devil in a New Dress'],
  missed: 'Selah',
  bottom: ['Stronger', 'Gold Digger', 'Mercy']
});

describe('the fixtures are the lists the tests describe', () => {
  const count = (facts, name) => facts.albums.find(album => album.name === name).count;

  test('TWO_GRAD: 2 Graduation songs of 10, 5 from the College Trilogy era, 9 hits', () => {
    expect(TWO_GRAD.size).toBe(10);
    expect(count(TWO_GRAD, 'Graduation')).toBe(2);
    expect(count(TWO_GRAD, 'The College Dropout')).toBe(2);
    expect(TWO_GRAD.eras.find(era => era.name === 'College Trilogy').count).toBe(5);
    expect(TWO_GRAD.hits).toBe(9);
  });

  test('HALF_MBDTF: 5 of 10; SHORT: 3 Graduation songs of 6', () => {
    expect(count(HALF_MBDTF, 'My Beautiful Dark Twisted Fantasy')).toBe(5);
    expect(SHORT.size).toBe(6);
    expect(count(SHORT, 'Graduation')).toBe(3);
  });
});

describe('wrongClaim: shares of the list', () => {
  test('the line from the bug report is caught: "half your list is Graduation" for 2 of 10', () => {
    expect(wrongClaim('Half your list is Graduation. I made other albums.', TWO_GRAD)).toEqual(expect.any(String));
  });

  test.each([
    'Most of this list is Graduation and you call that range.',
    'The majority of your picks came off Graduation.',
    'Your whole list is Graduation. That is not a ranking, that is a tracklist.',
    'This top 10 is nothing but Graduation.',
    '40% of your top 10 is Graduation.',
    'Half of these songs are from The College Dropout.'
  ])('an overstated share is caught: %s', line => {
    expect(wrongClaim(line, TWO_GRAD)).toEqual(expect.any(String));
  });

  test.each([
    ['Half your list is My Beautiful Dark Twisted Fantasy. I respect the tunnel vision.', HALF_MBDTF],
    ['Half your list is MBDTF.', HALF_MBDTF],
    ['Half your top six is Graduation.', SHORT],
    ['Half your list is the College Trilogy and you never left campus.', TWO_GRAD],
    ['Half your list is Graduation and The College Dropout.', TWO_GRAD],
    ['Half of this list was out before 2008.', TWO_GRAD],
    ['20% of this list is Graduation. TWENTY.', TWO_GRAD],
    ['Your whole list is hits. You ranked the radio.', TWO_GRAD],
    ['Most of your list is the College Trilogy and the rest is apologies.', factsFor({ top: ['Stronger', 'Flashing Lights', 'All Falls Down', 'Jesus Walks', 'Gold Digger', 'Touch the Sky', 'Bound 2', 'POWER', 'Praise God', 'Heartless'] })]
  ])('a true share passes: %s', (line, facts) => {
    expect(wrongClaim(line, facts)).toBeNull();
  });

  test.each([
    'Half the world bows to Stronger and you finally agreed.',
    'You gave it half a chance.',
    'Most people would not understand this list. I do.',
    'The whole world heard Stronger. You put it first.',
    'I am giving you 110% and you gave me this.'
  ])('"half", "most" and "whole" that are not about the list pass: %s', line => {
    expect(wrongClaim(line, TWO_GRAD)).toBeNull();
  });
});

describe('wrongClaim: song counts', () => {
  test.each([
    'Three Graduation songs. THREE.',
    'You gave The College Dropout four songs and Yeezus one.',
    'Five songs from Graduation and none from Yeezus.',
    '3 tracks off Graduation and you still slept on Homecoming.'
  ])('a wrong count for a named album is caught: %s', line => {
    expect(wrongClaim(line, TWO_GRAD)).toEqual(expect.any(String));
  });

  test.each([
    ['Two Graduation songs. TWO. I made thirteen.', TWO_GRAD],
    ['Two songs from Graduation, two from The College Dropout and you call it a career.', TWO_GRAD],
    ['Ten songs and not one from Watch the Throne in the top.', TWO_GRAD],
    ['All ten picks are hits. Bow in the presence of the radio.', TWO_GRAD],
    ['Runaway in your bottom three. Three songs I would have carried to the top.', TWO_GRAD],
    ['I gave you 13 songs on Graduation and you took two.', TWO_GRAD],
    ['Five songs from My Beautiful Dark Twisted Fantasy. FIVE.', HALF_MBDTF],
    ['Three Graduation songs out of six. That is a start.', SHORT],
    ['Six songs. I made ten albums before lunch.', SHORT]
  ])('a true count passes: %s', (line, facts) => {
    expect(wrongClaim(line, facts)).toBeNull();
  });

  test('a digit inside a title is not read as a count', () => {
    expect(wrongClaim('Bound 2 hits different when you rank it seventh.', TWO_GRAD)).toBeNull();
    expect(wrongClaim('Father Stretch My Hands, Pt. 1 songs like that do not sit at #8 by accident.', TWO_GRAD)).toBeNull();
  });

  test('a count with no album or era beside it is not judged: it could be counting anything', () => {
    expect(wrongClaim('You put Stronger at #1 and then played it safe for nine more picks.', TWO_GRAD)).toBeNull();
    expect(wrongClaim('Runaway in your bottom three. Four songs I would have carried to the top.', TWO_GRAD)).toBeNull();
  });

  test('a count for an album whose songs sit in the bottom picks or the near miss passes', () => {
    expect(wrongClaim('One Watch the Throne song and it missed. 1 song.', TWO_GRAD)).toBeNull();
  });
});

describe('wrongClaim: ranks', () => {
  test.each([
    'You put Flashing Lights at #5.',
    'Stronger sitting at number three like that is normal.',
    'Heartless came in 4th. FOURTH.',
    'POWER third? No one man should have all that power.',
    'N****s in Paris at #9 and you sleep fine.'
  ])('a wrong rank for a named song is caught: %s', line => {
    expect(wrongClaim(line, TWO_GRAD)).toEqual(expect.any(String));
  });

  test.each([
    'You put Stronger at #1 and left N****s in Paris at #11.',
    'Stronger is the #1 song ever made and you agreed.',
    'POWER sixth. No one man should have all that power, and you proved it.',
    'Heartless at number ten. How could you be so heartless?',
    'Bound 2 at #7. Uh-huh, honey.',
    'Flashing Lights came 2nd to Stronger and that is the only race that matters.',
    'I am the #1 human being in music and you put Runaway at the bottom.',
    'Stronger at #1 but Flashing Lights deserved it.'
  ])('a true rank, or a "#1" that is not about the list, passes: %s', line => {
    expect(wrongClaim(line, TWO_GRAD)).toBeNull();
  });
});

describe('wrongClaim: which song came last', () => {
  test.each([
    ['You ranked Carnival dead last. A song that went to #1 on the Hot 100.', SHORT],
    ['You put Gold Digger last. I am saying you are wrong.', SPREAD],
    ['Street Lights at #1 and Gold Digger last.', SPREAD],
    ['Mercy dead last and you sleep fine.', SPREAD]
  ])('a bottom pick that is not the lowest is caught when it is called last: %s', (line, facts) => {
    expect(wrongClaim(line, facts)).toMatch(/last/);
  });

  test.each([
    ['You put Fade dead last and Carnival right above it.', SHORT],
    ['Stronger dead last almost killed me.', SPREAD],
    ['Preacher Man at #9 but Stronger last.', SPREAD],
    ['Stronger, Gold Digger and Mercy last. Three classics.', SPREAD],
    ['Gold Digger and Mercy, last too.', SPREAD],
    ['Gold Digger at the bottom. At last, a list with nerve.', SPREAD],
    ['You ranked three of them dead last.', SPREAD],
    ['Last Call is not even here and you put Gold Digger near the bottom.', SPREAD]
  ])('the lowest song, a group of bottom picks, or a "last" about something else passes: %s', (line, facts) => {
    expect(wrongClaim(line, facts)).toBeNull();
  });
});

describe('wrongClaim: how many albums are missing', () => {
  test.each([
    'Ten albums missing and still one song each.',
    'You left out nine albums. NINE.',
    'You skipped 5 albums like they were closed on Sunday.'
  ])('a wrong number of missing albums is caught: %s', line => {
    expect(wrongClaim(line, SPREAD)).toMatch(/albums/);
  });

  test.each([
    'Seven albums missing and you call it range.',
    'You left 7 albums out of your top ten.',
    'Ten albums, ten picks, no repeats.',
    'I made ten albums before you made this list.',
    'Seventeen albums and you skipped the best one.'
  ])('the true number, or a number of albums that is not about missing ones, passes: %s', line => {
    expect(wrongClaim(line, SPREAD)).toBeNull();
  });
});

describe('wrongClaim: lines Claude really wrote for these lists pass when they are true', () => {
  test.each([
    ['Stronger and Flashing Lights at #1 and #2. You put Graduation on the podium and still gave it only two spots.', TWO_GRAD],
    ['Four of your top five are The College Dropout and Late Registration, plus Graduation.', TWO_GRAD],
    ['Violent Crimes and Feel the Love, last too. You left the ye and Kids See Ghosts albums out of the building completely.', TWO_GRAD],
    ['Stronger at #1 and Flashing Lights at #2. Graduation gets two of your top spots.', TWO_GRAD],
    ['Flashing Lights at #2 too. Two Graduation songs up top, and you still left Runaway at the bottom.', TWO_GRAD],
    ['Seven of your top ten are the biggest hits and five are from one album.', HALF_MBDTF],
    ['Five of your ten are My Beautiful Dark Twisted Fantasy.', HALF_MBDTF],
    ['Half your top ten is My Beautiful Dark Twisted Fantasy. You gave one album five slots.', HALF_MBDTF],
    ['Five Dark Twisted Fantasy songs in your top ten.', HALF_MBDTF],
    ['You put POWER at #1 and Gold Digger dead last.', HALF_MBDTF],
    ['Black Skinhead finished #11. One spot from your top 10, and you left it outside.', HALF_MBDTF],
    ['Carnival at #9 and Ghost Town at #7.', HALF_MBDTF],
    ['Selah sat at #11, one spot from your top ten, and you let Devil in a New Dress take it.', SPREAD],
    ['Hold My Liquor at #2, Gone at #5, Preacher Man at #9.', SPREAD],
    ['Graduation takes three of your top three. Class is in session.', SHORT],
    ['Three Graduation songs in your top six and not one College Dropout song.', SHORT],
    ['Half your list is Graduation. Can\'t Tell Me Nothing, I Wonder, Homecoming.', SHORT],
    ['Ultralight Beam is #4, and I respect it. Runaway at #5 and all.', SHORT]
  ])('%s', (line, facts) => {
    expect(wrongClaim(line, facts)).toBeNull();
  });

  // Every line here was true and was dropped by the first version of the check ([quote] stands in for a lyric)
  test.each([
    ['Five Fantasy songs in your top 10 and not one Yeezus. You said "[quote]" and then picked favorites.', HALF_MBDTF],
    ['Five Fantasy songs, and not one from The College Dropout. "[quote]" is what you should be saying.', HALF_MBDTF],
    ['Carnival in your top 10 and Vultures 1 hit #1 after 13 years. Your ear was early. [quote].', HALF_MBDTF],
    ['Carnival in your top ten, a #1 song after 13 years. You hear the future and you ranked it like it.', HALF_MBDTF],
    ['"I ain\'t saying you\'re a gold digger," but Gold Digger is second to last. You took the Late Registration hit and sent it to the basement.', SPREAD],
    ['"I ain\'t saying you\'re a hit dodger," but Gold Digger is second to last and only one of your top 10 is a hit. I\'m just saying.', SPREAD],
    ['"I ain\'t saying you\'re a gold digger," but you ranked Gold Digger second to last. [quote] on this list!', SPREAD],
    ['You ain\'t saying Gold Digger is bad, you just ranked it second to last. [quote] Between you and the classics!', SPREAD],
    ['You put Gold Digger second to last. "I ain\'t saying you\'re a bad ranker," but Broke Phi Broke would have taken you in.', SPREAD],
    ['Gold Digger second to last, Mercy third to last. You want a prenup with your own favorite artist.', SPREAD],
    ['Carnival went to #1 for the first time in 13 years and you gave it second to last. "[quote]" no.', SHORT],
    ['Fade dead last? Carnival second to last? "[quote]?" Nobody, so you did it to yourself.', SHORT],
    ['Carnival is your second-to-last pick. [quote] from that ranking, because I take it personally.', SHORT],
    ['Fade dead last. Carnival second to last. [quote], I need to lie down.', SHORT],
    ['Carnival is your second to last. Fade is dead last. [quote], or just the hits?', SHORT],
    ['Fade dead last? Carnival second to last? You buried a #1 hit, and [quote] about it.', SHORT],
    ['Three of your top six are Graduation. I Wonder, Homecoming, and that #1. You do [quote]. Constantly. Good.', SHORT]
  ])('a true line the first version dropped: %s', (line, facts) => {
    expect(wrongClaim(line, facts)).toBeNull();
  });

  test('a chart position beside a song title is not read as its rank on the list', () => {
    expect(wrongClaim('Carnival is #1 on the Hot 100 and you put it ninth.', HALF_MBDTF)).toBeNull();
  });

  test('a rank is only judged right beside the song it is given to', () => {
    expect(wrongClaim('Stronger and Flashing Lights at #1 and #2.', TWO_GRAD)).toBeNull();
    expect(wrongClaim('Stronger at #1 and Flashing Lights at #3.', TWO_GRAD)).toMatch(/3/);
    expect(wrongClaim('You ranked Hold My Liquor #2 and Gone #6.', SPREAD)).toMatch(/6/);
  });

  test('"nothing but Graduation" for 3 songs of 6 is caught', () => {
    expect(wrongClaim('Not one song from The College Dropout in your top six, and you got nothing but Graduation.', SHORT)).toEqual(expect.any(String));
  });
});

describe('wrongClaim: everything else passes', () => {
  test.each([
    'No one man should have all that power, and you proved it.',
    'This list only knows the hits. I respect the confidence.',
    'You left Yeezus out like it never happened.',
    "We all self-conscious, I'm just the first to admit it. You are the second.",
    'Sometimes I get emotional over fonts. Today it is this list.',
    ''
  ])('%s', line => {
    expect(wrongClaim(line, TWO_GRAD)).toBeNull();
  });

  test('the reason names what was claimed', () => {
    expect(wrongClaim('Half your list is Graduation.', TWO_GRAD)).toMatch(/half/i);
    expect(wrongClaim('You put Flashing Lights at #5.', TWO_GRAD)).toMatch(/5/);
  });
});
