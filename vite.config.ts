


// #region Imports

import react from '@vitejs/plugin-react'; // What: React. Why: Vite needs the React plugin to compile JSX. How: This is called first in the plugins array.


import { defineConfig  } from 'vite';      // What: Define Config. Why: Vite's config helper passes the config through with its types. How: This wraps VIT_CON_OBJ.
import { join          } from 'node:path'; // What: Join. Why: The 404 page is written beside the built index.html. How: This joins the build folder with the file's name.
import { writeFileSync } from 'node:fs';   // What: Write File Sync. Why: The 404 page is a file of the build. How: This writes it.


import type { Plugin } from 'vite'; // What: Plugin. Why: Each build step below is a Vite plugin. How: This types what each one returns, which types its hooks.

// #endregion Imports



/**
 * vite.config.ts = Vite Config
 *
 * @summary
 * The build and dev server config. It compiles React, reads CSS module class
 * names as camelCase keys, and, for production builds only, compacts
 * index.html, which Vite processes but never minifies, so the page's comments,
 * indentation, and JSON-LD whitespace stay out of what visitors download.
 * The built page also preloads the hero's logo, its largest first paint, and
 * the 404 page gets a raw page of its own. The build also ships every asset as
 * its own file rather than inlining small ones, which the security policy
 * would refuse, and writes a source map beside its script, since the code is
 * public. Every other setting stays at Vite's default, including copying the
 * files in public/ (such as the favicons) into the build untouched.
 *
 * Sections:
 *  - Constants
 *  - Helpers
 *  - Exports
 *
 * @author z4nta0 <https://github.com/z4nta0>
 *
*/



// #region Constants

const CAN_LIN_REG = /<link\b[^>]*\brel=['"]canonical['"][^>]*>\n?/;                              // What: Canonical Link Regular Expression. Why: The canonical names the home page, so it belongs on no other. How: This matches the tag and the line break after it.
const LOG_PRE_REG = /<link\b(?=[^>]*\brel=['"]preload['"])(?=[^>]*\bas=['"]image['"])[^>]*>\n?/; // What: Logo Preload Regular Expression. Why: The 404 page doesn't show the hero's logo. How: This matches the preload logPreFun adds and the line break after it.

// #endregion Constants



// #region Helpers

// #region logPreFun

/**
 * logPreFun = Logo Preload Function
 *
 * @summary
 * Builds the Vite plugin that has the shipped page fetch the hero's full logo
 * while the site's script is still loading. The logo is the home page's
 * largest first paint, and React adds its image only once the script has run,
 * so the browser otherwise finds it late. For production builds only, this
 * adds a high priority preload of the built logo to the page's head. The
 * build stops if it has no such file, so a renamed logo can't quietly drop
 * the preload.
 *
 * @author z4nta0 <https://github.com/z4nta0>
 *
 * @param void - This function takes no parameters.
 *
 * @returns The plugin object, for the config's plugins array.
 *
 * @example
 * ```ts
 * logPreFun() // => { apply, name, transformIndexHtml }
 * ```
 *
*/

const logPreFun = () : Plugin => ({ // What: Logo Preload Function. Why: The hero's logo shouldn't wait for the script before it starts loading. How: This returns a build-only Vite plugin that preloads it from the page itself.


	apply : 'build',        // What: Apply. Why: Only a build knows the logo's hashed name. How: This runs the plugin only during a production build.
	name  : 'logo-preload', // What: Name. Why: Vite reports a plugin's warnings and errors under its name. How: This names the plugin.

	transformIndexHtml : ( htmTexStr, cotIndObj ) => { // What: Transform Index HTML Hook. Why: The preload belongs in the page's head. How: This finds the built logo and adds its tag.


		const logFilStr = Object.keys( cotIndObj.bundle ?? {} ).find( ( bunFilStr ) => /^assets\/logo-full-[^/]+\.svg$/.test( bunFilStr ) ); // What: Logo File String. Why: The built name carries a hash. How: This finds the full logo in the bundle.


		if ( !logFilStr ) throw new Error( 'The build should have a logo-full SVG for the page to preload, and has none.' ); // What: Missing Logo Guard. Why: A renamed logo would quietly drop the preload. How: This stops the build, naming the file it looked for.



		return { // What: Page And Tag Return. Why: Vite adds the tags a hook returns to the page. How: This keeps the page as it is and adds the preload.


			html : htmTexStr,                                                                                                                                                   // What: HTML. Why: The page itself stays as it is. How: This hands it back unchanged.
			tags : [ { attrs : { as : 'image', fetchpriority : 'high', href : `/${ logFilStr }`, rel : 'preload', type : 'image/svg+xml' }, injectTo : 'head', tag : 'link' } ] // What: Tags. Why: The logo should start loading with the page. How: This adds one preload link for it, at the priority the hero's image asks for.


		};


	}


});

// #endregion logPreFun



// #region minHtmFun

/**
 * minHtmFun = Minify HTML Function
 *
 * @summary
 * Builds the Vite plugin that compacts the shipped index.html. Vite injects
 * the bundle's script and stylesheet tags into the page but otherwise ships
 * it as written, with every comment and indentation level the formatting
 * rules give it. For production builds only, this re-serializes the
 * page's JSON-LD on one line, which also fails the build if that JSON is
 * ever invalid, strips the page's HTML comments and the comment inside its
 * external script tag, trims every line, and drops blank lines. The
 * newlines between lines are kept, so text wrapped across lines keeps the
 * space between its words. It runs after Vite's own transforms, so the tags
 * Vite injects are compacted too. The dev server serves the page as written.
 *
 * @author z4nta0 <https://github.com/z4nta0>
 *
 * @param void - This function takes no parameters.
 *
 * @returns The plugin object, for the config's plugins array.
 *
 * @example
 * ```ts
 * minHtmFun() // => { apply, name, transformIndexHtml }
 * ```
 *
*/

const minHtmFun = () : Plugin => ({ // What: Minify HTML Function. Why: index.html ships as written unless something minifies it. How: This returns a build-only Vite plugin that does.


	apply : 'build',               // What: Apply. Why: The dev server should serve the page as written. How: This runs the plugin only during a production build.
	name  : 'minify-shipped-page', // What: Name. Why: Vite reports a plugin's warnings and errors under its name. How: This names the plugin.

	transformIndexHtml : { // What: Transform Index HTML Hook. Why: Vite processes index.html but doesn't minify it. How: This compacts the page after Vite's own changes.


		order : 'post', // What: Order. Why: The page should be compacted only after Vite has injected the bundle's script and stylesheet tags. How: This runs after Vite's own transforms.

		handler : ( htmTexStr ) => { // What: Handler. Why: This is the plugin's actual work. How: This rewrites the JSON-LD on one line, strips comments, then drops indentation and blank lines.


			return htmTexStr                                                                               // What: Compacted Page Return. Why: Vite writes whatever this returns as the shipped page. How: This chains each compaction over the page's text.
				.replace( /(?<=<script type='application\/ld\+json'>)[\s\S]*?(?=<\/script>)/g, ( jsoTexStr ) => JSON.stringify( JSON.parse( jsoTexStr ) ) ) // What: JSON-LD Compaction. Why: Structured data reads the same without its indentation, and invalid JSON should stop the build rather than ship. How: This parses each JSON-LD script's contents and writes them back on one line.
				.replace( /(<script\b[^>]*\bsrc=[^>]*>)\s*(?:\/\*[\s\S]*?\*\/\s*)+(<\/script>)/g, '$1$2' ) // What: External Script Comment Strip. Why: An external script's only content is its comment. How: This empties the tag.
				.replace( /<!--[\s\S]*?-->/g, '' )                                                         // What: HTML Comment Strip. Why: Comments mean nothing to the browser. How: This removes every HTML comment.
				.split( '\n' )                                                                             // What: Line Split. Why: Indentation and blank lines are dropped line by line. How: This splits the page into lines.
				.map( ( linTexStr ) => linTexStr.trim() )                                                  // What: Indentation Trim. Why: Indentation means nothing to the browser. How: This trims each line.
				.filter( Boolean )                                                                         // What: Blank Line Filter. Why: Blank lines mean nothing to the browser. How: This drops every empty line.
				.join( '\n' );                                                                             // What: Line Join. Why: The page has to be one string again. How: This rejoins the remaining lines with newlines, which keep the spaces between words in wrapped text.


		}


	}


});

// #endregion minHtmFun



// #region notPagFun

/**
 * notPagFun = Not-Found Page Function
 *
 * @summary
 * Builds the Vite plugin that gives the 404 page a raw page of its own,
 * 404.html, which public/_redirects serves for every address the site doesn't
 * have. It's the built index.html with what belongs only to the home page
 * taken out, its canonical link and its logo preload. The app inside is the
 * same, so its router still shows the 404 page. The build stops if either tag
 * is missing. On the dev server, which writes no files, every address but the
 * root loses the canonical the same way.
 *
 * @author z4nta0 <https://github.com/z4nta0>
 *
 * @param void - This function takes no parameters.
 *
 * @returns The plugin object, for the config's plugins array.
 *
 * @example
 * ```ts
 * notPagFun() // => { name, transformIndexHtml, writeBundle }
 * ```
 *
*/

const notPagFun = () : Plugin => ({ // What: Not-Found Page Function. Why: An unknown address shouldn't claim to be the home page or download its logo. How: This returns a Vite plugin that writes the 404 page's own raw page.


	name : 'not-found-page', // What: Name. Why: Vite reports a plugin's warnings and errors under its name. How: This names the plugin.

	transformIndexHtml : ( htmTexStr, cotIndObj ) => { // What: Transform Index HTML Hook. Why: On the dev server an unknown address should serve the tags the built site does. How: This takes the canonical out for every address but the root, and leaves a build's page alone.


		const reqPatStr = ( cotIndObj.originalUrl ?? '/' ).split( /[?#]/ )[ 0 ]; // What: Requested Path String. Why: Only the root is the home page. How: This reads the address without its query, and a build, which has none, reads as the root.



		return reqPatStr === '/' ? htmTexStr : htmTexStr.replace( CAN_LIN_REG, '' ); // What: Page Return. Why: Vite serves whatever this returns. How: This gives the home page as it is and any other without the canonical.


	},

	writeBundle : ( outOptObj, bunOutObj ) => { // What: Write Bundle Hook. Why: The page copies the finished index.html, minified and with its tags in place. How: This edits a copy of it and writes it into the build folder.


		const indFilObj = bunOutObj[ 'index.html' ];                                     // What: Index File Object. Why: The page starts from the built home page. How: This finds it in the bundle.
		const indHtmStr = indFilObj?.type === 'asset' ? String( indFilObj.source ) : ''; // What: Index HTML String. Why: The tags are edited as text. How: This reads the page, or an empty string if it's missing.


		for ( const tagPatReg of [ CAN_LIN_REG, LOG_PRE_REG ] ) if ( !tagPatReg.test( indHtmStr ) ) throw new Error( `The built index.html should match ${ tagPatReg } for the 404 page to change, and doesn't.` ); // What: Missing Tag Guard. Why: A reworded tag would quietly stay in the 404 page. How: This stops the build, naming the pattern that found nothing.



		writeFileSync( join( outOptObj.dir ?? '', '404.html' ), indHtmStr.replace( CAN_LIN_REG, '' ).replace( LOG_PRE_REG, '' ) ); // What: Page Write Call. Why: Netlify serves this file for unknown addresses. How: This takes the home page's two tags out and writes the result beside index.html.


	}


});

// #endregion notPagFun


const VIT_CON_OBJ = defineConfig({ // What: Vite Config Object. Why: Vite reads its whole configuration from this file's default export. How: This builds the config, including the plugins above.


	build   : { assetsInlineLimit : 0, sourcemap : true },          // What: Build. Why: Vite inlines any asset under 4 KB as a data: URI, which the Content-Security-Policy refuses as an image source, so the logo mark and the contact form's select arrow would vanish, and a live error is easier to trace in readable source, which is public on GitHub already. How: This turns inlining off, so every asset ships as its own file, and writes a source map beside the script, which browsers fetch only for their developer tools.
	css     : { modules : { localsConvention : 'camelCaseOnly' } }, // What: CSS. Why: CSS modules expose each class name as a camelCase key only, so the modifier class .aboStoPar--lead is read as cssModObj.aboStoParLead, per the CSS modules rules. How: This sets the locals convention.
	plugins : [ react(), logPreFun(), minHtmFun(), notPagFun() ]    // What: Plugins. Why: Vite builds the site through these plugins, in this order. How: This lists React, the logo preload, the page minifier, and the 404 page.


});

// #endregion Helpers



// #region Exports

export default VIT_CON_OBJ; // What: Default Export. Why: Vite reads its config from this file's default export. How: This exports VIT_CON_OBJ.

// #endregion Exports


