// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One behaviour suite, two implementations of the same contract: the in-memory transport (the tests' server)
 * and the HTTP client against the real server app. What the page is told by one, it must be told by the other,
 * so a rule changed on only one side fails here instead of showing up in a browser.
 */
import { httpSubject, memorySubject, runConformance } from './conformanceSuite';

runConformance([memorySubject(), { name: 'HTTP client against the server', make: httpSubject }]);
