/** The engine's one seam to the show rule (9b, DESIGN-the-engine-moves, amended 16 Dec 2026, 02:48Z): the only file of the
 *  engine's source that imports a path leaving its folder. Every other file takes the show rule from here. When a registry
 *  exists the path becomes a name, here and nowhere else (step 10). Each name comes from the file it always came from. */
export { CAVEAT_MARK, CAVEAT_UNWRITTEN, CAVEAT_WRITTEN, KEPT_AMOUNT, NETWORK, PUBLIC_USE, UNCLEAR, caveatOf, dayOf, hasReview, isNote, isUnreviewed, markOf, mayDraw, mayDrawForMembers, recordProblem, reviewGiven, unwrittenOn } from '../../show-rule/src/index.mjs'
export { ASK_FIRST } from '../../show-rule/src/caveat.mjs'
export { inFileNames } from '../../show-rule/src/edition.mjs'
export { leaveOffOf } from '../../show-rule/src/leave-off.mjs'
export { handlesOf, nameFinder, nameHits, namesOf, pageNameProblems, statesAmount, statesAmountInText, withoutReorders, withoutUnseen } from '../../show-rule/src/private-fields.mjs'
