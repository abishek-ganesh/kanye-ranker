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
