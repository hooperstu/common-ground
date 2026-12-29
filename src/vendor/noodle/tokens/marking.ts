/**
 * Protective-marking colours: the fill and text of a marking banner or tag.
 * Not an intent and not themed: a marking keeps one colour in dark, light,
 * print and every brand, so people learn it once, and danger red stays for
 * destructive actions.
 *
 * The UK Government Security Classifications policy and JSP 440 set markings
 * by text and give no colours. These are the MOD.UK Design System palette
 * colours that match the traditional paper and folder colours (Stuart, CAT
 * owner, 20 Dec 2026), exact hex values from
 * design-system.service.mod.gov.uk/styles/colour:
 *
 *   OFFICIAL-SENSITIVE   grey     bright-grey   #becdd6
 *   SECRET               pink     muted-pink    #fa7699
 *   TOP SECRET           yellow   bright-yellow #ffc600
 *
 * Text on each is #0b0c0c (7.5:1 or more). OFFICIAL and UNCLASSIFIED have no
 * marking colour: their banner is the neutral surface, as unmarked paper is
 * white. Checked by `tokens:check`.
 */

export type MarkingTone = 'official-sensitive' | 'secret' | 'top-secret'

export const MARKING: Record<MarkingTone, { fill: string; fg: string; level: string; source: string }> = {
  'official-sensitive': { level: 'OFFICIAL-SENSITIVE', fill: '#becdd6', fg: '#0b0c0c', source: "MOD.UK bright-grey" },
  secret: { level: 'SECRET', fill: '#fa7699', fg: '#0b0c0c', source: 'MOD.UK muted-pink' },
  'top-secret': { level: 'TOP SECRET', fill: '#ffc600', fg: '#0b0c0c', source: 'MOD.UK bright-yellow' },
}

export const MARKING_TONES = Object.keys(MARKING) as MarkingTone[]

/** Each marking's text on its fill must pass as small text: the banner is type.2xs. */
export const MARKING_MIN_CONTRAST = 4.5
