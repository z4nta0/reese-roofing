


// #region Imports

import { execFileSync  } from 'node:child_process'; // What: Exec File Sync. Why: Each engine's run checks a fresh production build. How: This runs Vite's build and waits for it to finish.
import { existsSync    } from 'node:fs';            // What: Exists Sync. Why: A request for a file the build doesn't have falls back to the page. How: This checks whether a built file exists.
import { expect        } from '@playwright/test';   // What: Expect. Why: The build passes only with no violations and a compacted page. How: This asserts each check.
import { fileURLToPath } from 'node:url';           // What: File URL To Path. Why: The build runs from the repo root, two folders above this file. How: This turns that folder's URL into a path.
import { readFileSync  } from 'node:fs';            // What: Read File Sync. Why: Built files and the headers file are read from disk. How: This reads each one.
import { statSync      } from 'node:fs';            // What: Stat Sync. Why: A path the build has as a folder isn't a file to serve. How: This reads whether a path is a file.
import { test          } from '@playwright/test';   // What: Test. Why: Each check of the build is its own test. How: This declares them.


import type { Page } from '@playwright/test'; // What: Page. Why: The serving helper drives a Playwright page. How: This types its page parameter.

// #endregion Imports



/**
 * build.spec.ts = Build Spec
 *
 * @summary
 * Checks the production build, in whichever engine the project runs, where the
 * other suites only ever see the dev server. Each engine builds the site into
 * its own folder under tests/output, then serves those built files to the
 * browser through Playwright's request routing, sending every header Netlify's
 * _headers file sets for the whole site, the Content-Security-Policy included,
 * answering the root with index.html, and answering any other path without a
 * file of its own with 404.html, as _redirects does. The home page and the 404
 * page at desktop size, and the home page at phone size with the drawer open,
 * must each render without a single security policy violation, which catches a
 * new inline style or script, or a file from another origin, that the policy
 * would block on the live site. The built index.html must also arrive
 * compacted, as vite.config's page minifier promises: no HTML comments, no
 * indentation, no blank lines, and its JSON-LD valid and on one line, with its
 * full title still in place. It has to preload the hero's logo at high
 * priority, fetched once for both the preload and the image, and the logo has
 * to arrive without a fade. The built _headers has to let browsers keep the
 * build's assets for a year, and the 404 page's raw page has to leave out the
 * tags meant for the home page.
 *
 * Sections:
 *  - Constants
 *  - Helpers
 *  - Module Init
 *
 * @author z4nta0 <https://github.com/z4nta0>
 *
*/



// #region Constants

const ROO_DIR_STR = fileURLToPath( new URL( '../..', import.meta.url ) ); // What: Root Directory String. Why: Vite builds from the repo root, where vite.config.ts lives. How: This resolves the folder two levels above this spec.
const SIT_URL_STR = 'https://reese.test';                                 // What: Site URL String. Why: The built files are served under an address no real server answers, so every request reaches the routing helper. How: This is the origin each page opens on.



// #region TYP_MAP_OBJ

/**
 * TYP_MAP_OBJ = Type Map Object
 *
 * @summary
 * The media type each built file is served with, keyed by its extension,
 * the same types Netlify sends. Every row is one extension and its type, so
 * the rows carry no comments of their own.
 *
 * @author z4nta0 <https://github.com/z4nta0>
 *
*/

const TYP_MAP_OBJ : Record< string, string > = { // What: Type Map Object. Why: Each built file has to be served with its own content type, as Netlify would. How: Each key is a file extension and each value its media type.


	css         : 'text/css',
	html        : 'text/html',
	ico         : 'image/x-icon',
	js          : 'text/javascript',
	json        : 'application/json',
	png         : 'image/png',
	svg         : 'image/svg+xml',
	txt         : 'text/plain',
	webmanifest : 'application/manifest+json',
	woff2       : 'font/woff2'


};

// #endregion TYP_MAP_OBJ

// #endregion Constants



// #region Helpers

// #region sitHeaFun

/**
 * sitHeaFun = Site Headers Function
 *
 * @summary
 * Reads Netlify's _headers file from public/ and returns every header its
 * site-wide /* blocks set, by name, so a built file can be served with the
 * same headers Netlify sends with every response. Headers under any other
 * path are left out, since they wouldn't reach every file.
 *
 * @author z4nta0 <https://github.com/z4nta0>
 *
 * @param void - This function takes no parameters.
 *
 * @returns The site-wide headers, keyed by name.
 * @see {@link heaRecObj}
 *
 * @example
 * ```ts
 * sitHeaFun() // => { 'Content-Security-Policy' : "default-src 'self'; ..." }
 * ```
 *
*/

function sitHeaFun () : Record< string, string > {


	const heaRecObj : Record< string, string > = {}; // What: Header Record Object. Why: Each site-wide header is collected by name. How: This starts empty.

	const heaTexStr = readFileSync( `${ ROO_DIR_STR }public/_headers`, 'utf8' ); // What: Headers Text String. Why: The headers come from the file Netlify reads. How: This reads it from public/.


	for ( const matCurObj of heaTexStr.matchAll( /^\/\*\n((?:\t.*\n?)+)/gm ) ) for ( const [ , heaNamStr, heaValStr ] of matCurObj[ 1 ].matchAll( /^\t([^:]+): (.*)$/gm ) ) heaRecObj[ heaNamStr ] = heaValStr; // What: Site Header Loop. Why: Only a /* block's headers reach every response. How: This reads each header line of every site-wide block into the record.



	return heaRecObj; // What: Header Record Return. Why: The serving helper sends these headers with every response. How: This hands back every site-wide header, keyed by name.


}

// #endregion sitHeaFun



// #region serBuiFun

/**
 * serBuiFun = Serve Build Function
 *
 * @summary
 * Serves a production build to the page through Playwright's request routing,
 * the way Netlify would serve it. A request under the site's address gets the
 * built file at that path, typed by its extension, and the root gets
 * index.html, while any other path with no file of its own gets the built
 * 404.html with a 200, as the _redirects fallback does. Every response carries
 * the site-wide headers, so the browser enforces the real
 * Content-Security-Policy.
 *
 * @author z4nta0 <https://github.com/z4nta0>
 *
 * @param curPagObj - Current Page Object: The page to serve the build to.
 * @param outDirStr - Output Directory String: {@link outDirStr}
 *
 * @returns A promise that settles once the route is in place, with no value.
 *
 * @example
 * ```ts
 * serBuiFun(page, outDirStr) // => Promise<void>
 * ```
 *
*/

async function serBuiFun ( curPagObj : Page, outDirStr : string ) : Promise< void > {


	const sitHeaObj = sitHeaFun(); // What: Site Headers Object. Why: Every response carries the site-wide headers. How: This reads them once from _headers.


	await curPagObj.route( `${ SIT_URL_STR }/**`, ( rouCurObj ) => { // What: Build Route Call. Why: Every request under the site's address is answered from the build. How: This serves the matching built file, or the 404 page for any other path.


		const reqPatStr = new URL( rouCurObj.request().url() ).pathname;                      // What: Requested Path String. Why: A request names a file by its path. How: This reads the path from the request's address.
		const filPatStr = `${ outDirStr }${ reqPatStr === '/' ? '/index.html' : reqPatStr }`; // What: File Path String. Why: The root is the home page's own file. How: This joins the build folder with index.html for the root and with the request's path for the rest.
		const filFouBoo = existsSync( filPatStr ) && statSync( filPatStr ).isFile();          // What: File Found Boolean. Why: A path without a file of its own falls back to the 404 page. How: This checks the path names a built file.
		const serPatStr = filFouBoo ? filPatStr : `${ outDirStr }/404.html`;                  // What: Served Path String. Why: The fallback is the 404 page's raw page, as _redirects says. How: This picks the file, or 404.html when there's none.


		void rouCurObj.fulfill({ // What: Fulfill Call. Why: The browser should get the file the way Netlify sends it. How: This answers with the file's bytes, its content type, and every site-wide header; void marks the returned promise as deliberately unawaited.


			body        : readFileSync( serPatStr ),                                                       // What: Body. Why: The browser gets the built file itself. How: This reads its bytes.
			contentType : TYP_MAP_OBJ[ serPatStr.split( '.' ).pop() ?? '' ] ?? 'application/octet-stream', // What: Content Type. Why: The browser reads each file by its type. How: This looks the type up by extension, falling back to a generic binary type.
			headers     : sitHeaObj,                                                                       // What: Headers. Why: Every response carries the site-wide headers, the policy included. How: This sends the ones read from _headers.
			status      : 200                                                                              // What: Status. Why: Every path answers, the fallback included, as _redirects says. How: This sends a success status.


		});


	} );


}

// #endregion serBuiFun

// #endregion Helpers



// #region Module Init

test.describe( 'the production build', () => { // What: Build Group. Why: The build runs once per engine, before its checks. How: This groups them under one build step.


	let outDirStr = ''; // What: Output Directory String. Why: Each engine builds into its own folder, so parallel runs never write over each other. How: This holds the folder the build step chose.


	test.beforeAll( ( { browserName : engNamStr } ) => { // What: Build Step. Why: The checks need a fresh production build. How: This builds the site into a folder named for the engine.


		outDirStr = `${ ROO_DIR_STR }tests/output/build-${ engNamStr }`; // What: Output Directory Assignment. Why: Each engine needs its own build folder. How: This names it after the engine under tests/output, which git ignores.


		execFileSync( 'npx', [ 'vite', 'build', '--emptyOutDir', '--logLevel', 'warn', '--outDir', outDirStr ], { cwd : ROO_DIR_STR, stdio : 'inherit' } ); // What: Build Call. Why: The checks have to see what visitors download. How: This runs Vite's production build into the engine's folder, from the repo root.


	} );


	for ( const [ rouPatStr, vieWidNum, vieHeiNum, draOpeBoo ] of [ [ '/', 1440, 900, false ], [ '/missing', 1440, 900, false ], [ '/', 390, 844, true ] ] as const ) { // What: Page Loop. Why: The policy has to hold on every page and with the drawer open. How: Each row names a path, a viewport width and height, and whether to open the drawer. // What: Type Assertion Note. Why: Each row has to keep its own types, a string, two numbers, and a boolean, not one widened union. How: The closing as const types each row as a fixed tuple.


		test( `${ rouPatStr } at ${ vieWidNum.toLocaleString( 'en-US' ) }px${ draOpeBoo ? ' with the drawer open' : '' } runs under the security policy`, async ( { page : curPagObj } ) => { // What: Security Policy Test. Why: A style, script, or file the policy blocks would quietly break the live site, where the dev server never sends the policy. How: This serves the build with the real headers, opens the page, waits for its heading to show, opens the drawer on the row that asks for it, and checks nothing broke the policy.


			await curPagObj.setViewportSize( { height : vieHeiNum, width : vieWidNum } ); // What: Viewport Size Call. Why: The page is checked at the size its row names. How: This sizes the viewport to the row's width and height.

			await serBuiFun( curPagObj, outDirStr ); // What: Build Serve Call. Why: The page has to come from the build, with Netlify's headers. How: This routes every request under the site's address to the built files.

			await curPagObj.addInitScript( () => { // What: Violation Recorder. Why: A blocked style or script only reports itself through an event. How: This records every security policy violation from the moment the page loads.


				const vioLisArr : string[] = []; // What: Violation List Array. Why: Each violation has to be kept until the check reads it. How: This collects one description per violation.


				Reflect.set( window, 'vioLisArr', vioLisArr ); // What: Violation List Global Set. Why: The check reads the list from outside the page. How: This puts the array on the window.

				document.addEventListener( 'securitypolicyviolation', ( vioEveObj ) => vioLisArr.push( `${ vioEveObj.effectiveDirective } blocked ${ vioEveObj.blockedURI || 'inline content' }` ) ); // What: Violation Listener. Why: Each violation should be named in the failure. How: This records the directive it broke and what it blocked.


			} );

			await curPagObj.goto( `${ SIT_URL_STR }${ rouPatStr }` ); // What: Page Load Call. Why: The page is checked as a visitor first loads it. How: This opens the path on the site's address.


			await expect( curPagObj.getByRole( 'heading', { level : 1 } ) ).toBeVisible(); // What: Render Wait. Why: A page the policy stopped from rendering would also show no violations if nothing ran. How: This waits until the page's heading is on screen.



			if ( draOpeBoo ) await curPagObj.getByRole( 'button', { name : 'Toggle menu' } ).click(); // What: Drawer Open Call. Why: The open drawer sets its own styles, which the policy has to allow too. How: This clicks the toggle on the row that asks for it.



			await curPagObj.evaluate( () => document.fonts.ready ); // What: Fonts Ready Wait. Why: The fonts load from their own files, which the policy has to allow. How: This waits until every font face has loaded or failed.


			expect( await curPagObj.evaluate( () => Reflect.get( window, 'vioLisArr' ) ) ).toEqual( [] ); // What: No Violation Assertion. Why: The live site should break none of its own policy. How: This checks the recorder heard no violations.


		} );


	}



	test( 'the built page preloads the hero logo, fetched once and never faded in', async ( { page : curPagObj } ) => { // What: Logo Preload Test. Why: The logo is the page's largest first paint, and React adds its image only once the script has run, while a preload the image couldn't reuse would fetch it twice. How: This reads the preload from the built page, opens the page, and checks the hero's image shows the same file at high priority, asked for once, and that its entrance never changes its opacity.


		const pagTexStr = readFileSync( `${ outDirStr }/index.html`, 'utf8' ); // What: Page Text String. Why: The browser can only start early on what the raw page names. How: This reads the built index.html.
		const preLinArr = pagTexStr.match( /<link(?=[^>]*rel="preload")(?=[^>]*as="image")[^>]*>/g ) ?? []; // What: Preload Link Array. Why: The page should preload one image. How: This finds every image preload.
		const logPatStr = preLinArr[ 0 ]?.match( /href="([^"]+)"/ )?.[ 1 ] ?? '';                           // What: Logo Path String. Why: The built name carries a hash. How: This reads the address the preload names.

		const fetPatArr : string[] = []; // What: Fetched Path Array. Why: A file fetched twice shows the preload wasn't reused. How: This collects the path of each logo request.


		expect( preLinArr ).toHaveLength( 1 );                        // What: One Preload Assertion. Why: Each extra preload competes with the first paint. How: This checks the page preloads one image.
		expect( preLinArr[ 0 ] ).toContain( 'fetchpriority="high"' ); // What: Preload Priority Assertion. Why: The logo is the largest first paint. How: This checks the preload asks for high priority.

		await serBuiFun( curPagObj, outDirStr ); // What: Build Serve Call. Why: The page has to come from the build. How: This routes every request under the site's address to the built files.

		await curPagObj.route( `${ SIT_URL_STR }${ logPatStr }`, async ( rouCurObj ) => { // What: Logo Route. Why: The live site lets browsers keep its assets, and without that header an engine may fetch a preloaded file again. How: This notes each request for the logo and answers it with the built file and the assets' cache header.


			fetPatArr.push( logPatStr ); // What: Fetched Path Push. Why: Every fetch is counted. How: This records the logo's path.

			await rouCurObj.fulfill( { body : readFileSync( `${ outDirStr }${ logPatStr }` ), contentType : 'image/svg+xml', headers : { 'cache-control' : 'public, max-age=31536000, immutable' } } ); // What: Cached Reply Call. Why: The page should get the logo as the live site sends it. How: This answers with the file and the header public/_headers gives /assets/.


		} );

		await curPagObj.goto( SIT_URL_STR ); // What: Page Load Call. Why: The logo loads as a visitor first opens the page. How: This opens the home page.


		const herLogObj = curPagObj.locator( `img[fetchpriority="high"][src="${ logPatStr }"]` ); // What: Hero Logo Object. Why: The preload is only useful to an image showing the same file. How: This finds the page's high priority image at the preload's address.


		await expect( herLogObj ).toBeVisible(); // What: Hero Logo Assertion. Why: A preload no image matches is fetched for nothing. How: This checks the one matching image is on screen.

		await expect.poll( () => herLogObj.evaluate( ( herLogEle ) => ( herLogEle as HTMLImageElement ).naturalWidth ) ).toBeGreaterThan( 0 ); // What: Logo Loaded Assertion. Why: Its requests are only all in once it has loaded. How: This waits until the image has a size. // What: Type Assertion Note. Why: The locator's element is typed as a plain element. How: The selector matches only images.


		const entProArr = await herLogObj.evaluate( ( herLogEle ) => herLogEle.parentElement!.getAnimations().flatMap( ( aniCurObj ) => ( aniCurObj.effect as KeyframeEffect ).getKeyframes().flatMap( ( keyCurObj ) => Object.keys( keyCurObj ) ) ) ); // What: Entrance Property Array. Why: The logo's frame carries its entrance. How: This lists every property the entrance's keyframes set, its fill keeping it listed after it ends. // What: Non-Null Note. Why: parentElement's type allows null. How: The logo always sits in its frame. // What: Type Assertion Note. Why: An animation's effect is typed as the general kind. How: A CSS animation's effect is always a keyframe effect.


		expect( entProArr ).toContain( 'transform' );   // What: Entrance Slide Assertion. Why: An empty list would pass the check below without proving anything. How: This checks the entrance slides the logo.
		expect( entProArr ).not.toContain( 'opacity' ); // What: No Fade Assertion. Why: Browsers don't count a fully transparent logo as painted, which would record the largest paint late. How: This checks the entrance never sets its opacity.
		expect( fetPatArr ).toHaveLength( 1 );          // What: Single Fetch Assertion. Why: A second fetch would mean the preload was wasted. How: This checks the logo was asked for once.


	} );



	test( 'the 404 page has a raw page of its own, without the home page tags', async ( { page : curPagObj } ) => { // What: Not-Found Page Test. Why: The page is served for every unknown address, so the home page's canonical would claim it's a copy, and the logo's preload would fetch a file it never shows. How: This compares the two built pages line by line, then opens an unknown address and checks it shows the 404 page without asking for the logo.


		const notTexStr = readFileSync( `${ outDirStr }/404.html`, 'utf8' );                                                 // What: Not-Found Text String. Why: The tags matter before any script runs. How: This reads the 404 page's built raw page.
		const pagTexStr = readFileSync( `${ outDirStr }/index.html`, 'utf8' );                                               // What: Page Text String. Why: The 404 page starts from the home page. How: This reads the built index.html.
		const remLinArr = pagTexStr.split( '\n' ).filter( ( linTexStr ) => !notTexStr.split( '\n' ).includes( linTexStr ) ); // What: Removed Line Array. Why: Only the home page's own tags should go. How: This lists each line of the home page the 404 page doesn't have.

		const fetPatArr : string[] = []; // What: Fetched Path Array. Why: A request for the logo would be a wasted download. How: This collects the path of every request.


		expect( remLinArr ).toHaveLength( 2 );                   // What: Removed Count Assertion. Why: Losing any other tag would break the page. How: This checks exactly two lines are gone.
		expect( remLinArr[ 0 ] ).toContain( "rel='canonical'" ); // What: No Canonical Assertion. Why: The canonical names the home page. How: This checks it's the first line gone.
		expect( remLinArr[ 1 ] ).toContain( 'as="image"' );      // What: No Logo Preload Assertion. Why: The page never shows the hero's logo. How: This checks its preload is the second line gone.

		await serBuiFun( curPagObj, outDirStr ); // What: Build Serve Call. Why: The page has to come from the build. How: This routes every request under the site's address to the built files.


		curPagObj.on( 'request', ( reqCurObj ) => fetPatArr.push( new URL( reqCurObj.url() ).pathname ) ); // What: Request Listener. Why: Every download is noted. How: This records each request's path.

		await curPagObj.goto( `${ SIT_URL_STR }/missing` ); // What: Page Load Call. Why: A visitor reaches the page through an address the site doesn't have. How: This opens one.

		await expect( curPagObj ).toHaveTitle( 'Page Not Found | Reese Roofing Portfolio Demo' ); // What: Not Found Title Assertion. Why: The app inside has to show the 404 page. How: This waits for its title.

		expect( fetPatArr.filter( ( fetPatStr ) => fetPatStr.includes( 'logo-full' ) ) ).toEqual( [] ); // What: No Logo Fetch Assertion. Why: The page has no use for the hero's logo. How: This checks nothing asked for it.


	} );



	test( '_headers lets browsers keep the built assets for a year', () => { // What: Asset Caching Test. Why: Without the rule, a returning visitor's browser asks after every asset again. How: This reads the built _headers and checks the assets folder's rule.


		expect( readFileSync( `${ outDirStr }/_headers`, 'utf8' ) ).toMatch( /^\/assets\/\*\n\tCache-Control: public, max-age=31536000, immutable$/m ); // What: Cache Rule Assertion. Why: Each asset's name changes with its contents, so it never goes stale. How: This checks the rule covers /assets/ with a year-long, immutable cache.


	} );



	test( 'the built page ships compacted', () => { // What: Compacted Page Test. Why: The page's comments and indentation are for its source, not for visitors to download, and vite.config's minifier only runs in a build. How: This reads the built index.html and checks it holds no HTML comments, indentation, or blank lines, still carries its full title, and ships its JSON-LD valid and on one line.


		const pagTexStr = readFileSync( `${ outDirStr }/index.html`, 'utf8' ); // What: Page Text String. Why: The checks read the page as it ships. How: This reads the built index.html.
		const jsoTexStr = pagTexStr.match( /<script type=['"]application\/ld\+json['"]>(.*?)<\/script>/s )?.[ 1 ] ?? ''; // What: JSON Text String. Why: The structured data is compacted onto one line, and has to stay valid. How: This reads the JSON-LD script's contents.


		expect( pagTexStr ).not.toContain( '<!--' );                                                      // What: No Comment Assertion. Why: HTML comments are for the source. How: This checks none survived the build.
		expect( pagTexStr ).not.toMatch( /^[ \t]/m );                                                     // What: No Indentation Assertion. Why: Indentation is for the source. How: This checks no line starts with a space or tab.
		expect( pagTexStr ).not.toMatch( /\n\s*\n/ );                                                     // What: No Blank Line Assertion. Why: Blank lines are for the source. How: This checks no two line breaks sit with only whitespace between them.
		expect( pagTexStr ).toContain( '<title>Reese Roofing | Portfolio Demo by techgeek.dev</title>' ); // What: Title Kept Assertion. Why: Compacting must not lose the page's content. How: This checks the full title still ships.
		expect( jsoTexStr ).not.toContain( '\n' );                                                        // What: One Line JSON Assertion. Why: The structured data's whitespace is for the source. How: This checks it ships on one line.
		expect( () => JSON.parse( jsoTexStr ) ).not.toThrow();                                            // What: Valid JSON Assertion. Why: Compacting must not break the structured data. How: This checks it still parses.


	} );


} );

// #endregion Module Init


