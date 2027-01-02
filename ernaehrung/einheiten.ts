/**
 * Stück, Scheibe, Dose, Glas: Mengen so, wie man sie isst. Gespeichert werden weiter Gramm oder Milliliter.
 * Zuerst gilt, was auf der Packung steht, dann der Name, sonst die Art des Lebensmittels. Alles außer der Packung sind übliche Größen, keine Messung.
 */
import { toAmount } from "./eigene";
import { cleanText } from "./naehrwerte";
import { fold } from "./schreibweise";

/** Was die Packung sagt, in g oder ml. `pieces` sind einzelne Teile darin, etwa 25 Scheiben zu je 20 g. */
export type Pack = { total?: number; serving?: number; piece?: number; drink?: boolean };
export type Measure = { key: string; one: string; many: string; amount: number; exact: boolean };

const plurals: Record<string, string> = {
  Becher: "Becher", Beutel: "Beutel", Blatt: "Blätter", Dose: "Dosen", Ei: "Eier", Esslöffel: "Esslöffel", Filet: "Filets", Flasche: "Flaschen", Glas: "Gläser",
  Handvoll: "Handvoll", Keks: "Kekse", Kelle: "Kellen", Knolle: "Knollen", Kugel: "Kugeln", Nugget: "Nuggets", Packung: "Packungen", Portion: "Portionen", Prise: "Prisen", Riegel: "Riegel", Rippe: "Rippen",
  Scheibe: "Scheiben", Schale: "Schalen", Schluck: "Schlucke", Spritzer: "Spritzer", Stange: "Stangen", Stück: "Stück", Tafel: "Tafeln", Tasse: "Tassen", Teelöffel: "Teelöffel", Teller: "Teller", Tüte: "Tüten", Zehe: "Zehen", Würfel: "Würfel", Kapsel: "Kapseln",
};

const compile = (list: readonly (readonly [string, string])[]): [RegExp, string][] => list.map(([pattern, units]) => [new RegExp(`(?<![\\p{L}])(?:${pattern})(?![\\p{L}])`, "gu"), units]);

/** Diese Wörter entscheiden, egal was danach kommt: „Red Bull Waldmeister-Eis“ ist eine Dose, „Proteinriegel Cookies“ ein Riegel. */
const leading = compile([
  ["kinder ?riegel|duplo|hanuta|knoppers", "Riegel 21"], ["kinder ?schoko\\w*", "Riegel 12.5"], ["kinder ?(joy|uberraschung|surprise)\\w*", "Ei 20"], ["kinder ?(pingui|maxi ?king|country)|milch-?schnitte", "Riegel 30"],
  ["\\w*riegel|snickers|mars|twix|bounty|kitkat|corny|kinder ?bueno", "Riegel 40"],
  ["whey|\\w*proteinpulver|eiweisspulver|casein|weight gainer", "Portion 30, Esslöffel 10, Teelöffel 4"],
  ["levl ?up", "Portion 8, Teelöffel 4"],
  ["red ?bull|effect", "Dose 250, Glas 200, Schluck 30"],
  ["energ(ie|y) ?drinks?|m[oø]nster(?! munch)|kong ?strong|rockstar", "Dose 500, Glas 200, Schluck 30"],
  ["hohes c|granini|valensina|punica", "Glas 200, Flasche 330, Schluck 30"],
  ["\\w*chips|chipsfrisch|pom-?bar|pringles|doritos", "Handvoll 25, Schale 50, Tüte 175"],
  ["\\w*pizza|flammkuchen", "Stück 120, Packung 350"],
  ["(milka|ritter ?sport)(?!.*(keks|cookie|kuchen|eis|riegel))", "Stück 5, Riegel 17, Tafel 100"],
]);

/** Reis und Nudeln wiegen gekocht ein Vielfaches. Auf der Packung stehen die Werte für trockene. */
const RICE = "Portion 180, Esslöffel 20, Tasse 160";
const PASTA = "Teller 250, Portion 180, Esslöffel 20";
const DRY: Record<string, string> = { [RICE]: "Portion 75, Tasse 180, Esslöffel 15", [PASTA]: "Portion 100, Handvoll 30" };
const COOKED = /gekocht|gegart|gedunstet|gebraten|express|mikrowelle|minuten? terrine|frischteig/;

/** Name und übliche Größen, das Gängigste zuerst. Die Namen sind ohne Umlaute geschrieben, wie fold() sie liefert. */
const rules = compile([
  // Getränke
  ["energy", "Dose 500, Glas 200, Schluck 30"],
  ["\\w*cola|coke|pepsi|fritz|7 ?up|schwip ?schwap|almdudler|bionade|club-?mate|fuze ?tea|durstloscher|\\w*colagetrank\\w*|fanta|sprite|mezzo|limo(nade)?|erfrischungsgetrank\\w*|brause|eistee|ice ?tea|spezi|tonic|bitter lemon|ginger ale|malzgetrank|malzbier", "Glas 200, Dose 330, Flasche 500"],
  ["\\w*wasser|volvic|gerolsteiner|evian|vittel|adelholzener|vilsa|schorle|\\w+schorle|\\w*getrank\\w*", "Glas 250, Flasche 500, Schluck 30"],
  ["capri-? ?sun", "Packung 200, Glas 200, Schluck 30"], ["\\w*(saft|nektar|smoothie)|smoothie", "Glas 200, Flasche 330, Schluck 30"],
  ["(?<!voll|alpen|butter|kokos|scheuer)milch|h-?milch|(kuh|frisch|hafer|mandel|soja|heu|land)milch|\\w*(vollmilch|kuhmilch|ziegenmilch|schafmilch) frisch|buttermilch|kefir|ayran|molke|\\w*drink|kakaogetrank|milchmischgetrank|trinkjoghurt|\\w*shake", "Glas 200, Tasse 150, Schluck 30"],
  ["espresso", "Tasse 40"], ["\\w*kaffee|cappuccino|latte( macchiato)?|\\w*tee|kakao|trinkschokolade|milchkaffee", "Tasse 150, Becher 250, Glas 200"],
  ["\\w*biere?|pils\\w*|radler|\\w*weizen|weissbier|kolsch|stout|export", "Flasche 500, Glas 300, Dose 500"],
  ["(?!\\w*schwein)\\w*wein|sekt|prosecco|champagner|gluhwein|bowle", "Glas 200, Flasche 750"],
  ["likor|\\w*likor|schnaps|wodka|whisk(e)?y|rum|gin|korn|\\w*brand|tequila|aquavit|grappa|sherry|cognac|\\w*geist", "Glas 20, Flasche 700"],
  ["cocktail", "Glas 250"],
  // Käse und Milchprodukte
  ["gouda|edamer|emmentaler|tilsiter|butterkase|schnittkase|\\w*kase|leerdammer|cheddar|maasdamer|appenzeller|bergkase|gruyere|raclette\\w*|havarti", "Scheibe 25, Stück 30, Würfel 5"],
  ["schmelzkase\\w*", "Scheibe 20, Stück 25, Esslöffel 20"], ["mozzarella", "Kugel 125, Scheibe 20"], ["parmesan|hartkase|grana padano|reibekase", "Esslöffel 10, Stück 30"],
  ["feta|hirtenkase|schafskase|salzlakenkase|camembert|brie|weichkase|harzer|sauermilchkase", "Stück 50, Scheibe 25, Würfel 10"],
  ["frischkase\\w*|streichkase", "Esslöffel 30, Teelöffel 10, Packung 200"], ["hutt?enkase|korniger frischkase|ricotta|mascarpone", "Esslöffel 30, Becher 200"],
  ["\\w*joghurt\\w*|skyr|\\w*quark\\w*|dickmilch", "Becher 150, Esslöffel 30, Schale 250"], ["\\w*pudding|milchreis|griessbrei|mousse\\w*|\\w*creme ?speise|gotterspeise|dessert", "Becher 150, Esslöffel 30"],
  ["sahne|kondensmilch|schlagsahne|kaffeesahne|schmand|creme fraiche|saure sahne", "Esslöffel 15, Becher 200, Teelöffel 5"],
  // Eier
  ["ei|eier|huhnerei(er)?|spiegelei|ruhrei|hartgekochtes ei|wachtelei", "Ei 55, Scheibe 6"], ["(ganse|puten|enten)ei(er)?", "Ei 80"], ["eigelb|huhnereigelb", "Ei 18"], ["eiklar|eiweiss|huhnereiklar", "Ei 33"],
  // Brot und Gebäck
  ["\\w*brot|\\w*mischbrot|pumpernickel|graubrot", "Scheibe 45, Stück 60"], ["\\w*toast(brot)?", "Scheibe 25"], ["knackebrot|zwieback|reiswaffel\\w*|maiswaffel\\w*", "Scheibe 10"],
  ["\\w*(brotchen|semmel|schrippe)|baguettebrotchen|buns?|bagel|ciabatta", "Stück 60, Scheibe 30"], ["\\w*baguette", "Scheibe 15, Stück 60, Stange 250"], ["laugen\\w*|\\w*brezel?|brezn?", "Stück 80"],
  ["croissant|\\w*hornchen|franzbrotchen|\\w*plunder\\w*|\\w*schnecke|blatterteig\\w*", "Stück 60"], ["wrap|\\w*tortilla|fladen|dur(u|ue)m", "Stück 60"], ["fladenbrot", "Stück 100"],
  ["\\w*(kuchen|torte|strudel|stollen|\\w*schnitte)|brownies?|tiramisu|cheesecake", "Stück 110"], ["muffin|cupcake|berliner|krapfen|donut|doughnut|windbeutel|eclair", "Stück 70"],
  ["\\w*(keks|kekse|platzchen|makronen?|cookies?|geback|waffelkeks)|spekulatius|lebkuchen|oreo|leibniz|butterkeks\\w*", "Keks 10, Handvoll 40"], ["\\w*waffeln?", "Stück 40"], ["pfannkuchen|eierkuchen|crepe|pancakes?|palatschinken", "Stück 70"],
  // Getreide und Beilagen
  ["\\w*musli\\w*|cornflakes|\\w*flakes|\\w*flocken|cerealien|granola|crunchy|porridge|frosties|cini minis", "Schale 50, Esslöffel 10, Handvoll 30"],
  ["\\w*mehl|\\w*grie(ss|s)|\\w*starke|\\w*kleie|paniermehl|semmelbrosel", "Esslöffel 10, Tasse 120, Teelöffel 3"],
  ["(?!milchreis)\\w*reis|bulgur|couscous|quinoa|hirse|amaranth|buchweizen|graupen", RICE],
  ["\\w*(nudeln?|teigwaren)|spaghetti|pasta|penne|fusilli|makkaroni|farfalle|tagliatelle|spatzle|ramen", PASTA], ["ravioli|tortellini|maultaschen?|gnocchi|schupfnudeln|pelmeni|gyoza", "Stück 15, Teller 250"], ["maultaschen?", "Stück 50, Teller 250"],
  ["\\w*(knodel|kloss|klosse|klosschen)", "Stück 80"],
  // Kartoffeln
  ["pommes\\w*|kartoffelecken|wedges|\\w*kroketten?|kartoffeltaschen?|potato ?wedges", "Portion 150, Handvoll 50, Stück 10"], ["kroketten?", "Stück 25, Portion 150"], ["kartoffelpuffer|reibekuchen|rosti|kartoffelrosti", "Stück 60"], ["kartoffelpuree|kartoffelbrei|\\w*puree", "Kelle 120, Esslöffel 40"],
  ["kartoffeln?|susskartoffeln?|pellkartoffeln?|salzkartoffeln?", "Stück 90, Portion 200"], ["\\w*chips|flips|erdnussflips|pringles|tortillachips|nachos|salzstangen|cracker|popcorn|doritos|\\w*sticks", "Handvoll 25, Schale 50, Tüte 175"],
  // Obst
  ["apfel|apfelsine|orangen?|birnen?|pfirsich|nektarine|granatapfel|quitte", "Stück 150, Scheibe 20"], ["\\w*bananen?", "Stück 120, Scheibe 6"], ["mandarinen?|clementinen?|kiwis?|feigen?|satsuma", "Stück 70"], ["pflaumen?|zwetschgen?|aprikosen?|mirabellen?|passionsfrucht|maracuja|litschi", "Stück 35, Handvoll 100"],
  ["erdbeeren?|\\w*beeren?|weintrauben?|trauben?|kirschen?|\\w*kirschen?|\\w*beere", "Handvoll 80, Schale 150"], ["(wein)?trauben?|kirschen?", "Handvoll 80, Stück 6, Schale 150"], ["erdbeeren?", "Stück 12, Handvoll 80, Schale 150"], ["ananas|\\w*melonen?|mango|papaya", "Scheibe 100, Stück 30, Schale 150"], ["avocado", "Stück 140, Esslöffel 20"], ["zitronen?|limetten?|limonen?", "Stück 80, Scheibe 8, Spritzer 3"], ["grapefruit|pampelmuse|pomelo", "Stück 250"],
  ["rosinen?|sultaninen?|datteln?|trockenobst|backpflaumen?|cranberr(y|ies)", "Handvoll 30, Esslöffel 15, Stück 8"], ["\\w*(kompott|mus|apfelmus)", "Schale 150, Esslöffel 30"],
  // Gemüse
  ["\\w*tomaten?", "Stück 90, Scheibe 15"], ["(cocktail|kirsch|cherry|rispen)tomaten?", "Stück 15, Handvoll 80"], ["\\w*gurken?", "Scheibe 6, Stück 400"], ["gewurzgurken?|cornichons?|essiggurken?|salzgurken?", "Stück 40, Scheibe 5"], ["paprika|gemusepaprika|aubergine|zucchini|kohlrabi", "Stück 180, Scheibe 10"], ["karotten?|mohren?|pastinaken?|rote ?bete|rube", "Stück 80, Scheibe 5"],
  ["\\w*zwiebeln?|schalotten?", "Stück 80, Scheibe 8, Esslöffel 10"], ["knoblauch", "Zehe 4, Knolle 50"], ["radieschen", "Stück 10"], ["spargel", "Stange 50"], ["\\w*salat|rucola|spinat", "Schale 80, Handvoll 25, Blatt 8"], ["(kartoffel|nudel|kraut|fleisch|eier|wurst|thunfisch|reis|krabben|geflugel)salat", "Portion 200, Esslöffel 40"], ["brokkoli|broccoli|blumenkohl|rosenkohl", "Portion 150, Stück 20"], ["oliven?", "Stück 4, Handvoll 30"],
  ["champignons?|\\w*pilze?|pfifferling|steinpilz|shiitake", "Stück 15, Handvoll 60, Portion 150"], ["(zucker)?mais|erbsen?|\\w*bohnen?|linsen?|kichererbsen?", "Esslöffel 25, Portion 150, Dose 250"], ["maiskolben", "Stück 200"], ["\\w*krauter|petersilie|schnittlauch|basilikum|dill", "Esslöffel 4, Teelöffel 1"],
  // Nüsse, Aufstriche, Fette, Würziges
  ["\\w*(nuss|nusse|kerne|mandeln?|cashews?|pistazien?)|mandel|erdnusse?|studentenfutter|\\w*samen|sesam|mohn", "Handvoll 30, Esslöffel 10, Teelöffel 4"], ["walnusse?|paranusse?", "Stück 5, Handvoll 30"],
  ["butter|\\w*butter|margarine|\\w*margarine|\\w*schmalz|\\w*fett", "Teelöffel 5, Esslöffel 12, Scheibe 10"], ["\\w*(nussbutter|nusscreme|nussmus|mandelmus)|nutella|nuss-nougat-creme|nussnugatcreme|\\w*aufstrich|marmelade|konfiture|\\w*konfiture|\\w*marmelade|\\w*gelee|honig|\\w*honig|sirup|\\w*sirup|hummus|biscoff", "Teelöffel 10, Esslöffel 20"],
  ["ol|\\w*ol|pesto|essig|\\w*essig", "Esslöffel 10, Teelöffel 4, Spritzer 2"], ["ketchup|\\w*ketchup|senf|\\w*senf|mayonnaise|mayo|remoulade|\\w*sauce|\\w*sosse|\\w*dressing|\\w*dip|salatcreme|tzatziki|meerrettich|tomatenmark", "Esslöffel 15, Teelöffel 5, Kelle 60"],
  ["salz|\\w*salz|pfeffer|zimt|gewurz\\w*|\\w*pulver|backpulver|hefe|gelatine|sussstoff", "Teelöffel 4, Prise 0.3"], ["zucker|\\w*zucker|puderzucker", "Teelöffel 4, Esslöffel 12, Würfel 3"], ["(protein|eiweiss|whey|casein|kakao|milch)\\w*pulver|whey\\w*|booster", "Portion 30, Esslöffel 10, Teelöffel 4"],
  // Süßes
  ["\\w*schokolade|milka|ritter ?sport|toblerone|lindt", "Stück 5, Riegel 17, Tafel 100"], ["ritter ?sport", "Stück 6, Tafel 100"], ["praline\\w*|\\w*praline|ferrero rocher|raffaello|toffifee|merci|trufel\\w*|schokobons?|schoko-?bons?", "Stück 10"], ["m ?& ?m('?s)?|skittles|smarties|tic ?tac", "Stück 1, Handvoll 30"], ["bonbons?|\\w*bonbon|gummibar\\w*|fruchtgummi|haribo|lakritz\\w*|marshmallows?|kaugummi|weingummi|drops", "Stück 3, Handvoll 30"],
  ["(?!\\w*reis)\\w*eis|eiscreme|speiseeis|sorbet|\\w*eiscreme", "Kugel 50, Stück 70, Becher 150"], ["magnum|cornetto|nogger|solero|eis am stiel", "Stück 80"], ["marzipan|nougat|nugat|krokant|turkischer honig", "Stück 15"],
  // Fleisch, Wurst, Fisch, Ersatz
  ["\\w*wurst|salame|salami|\\w*salami|lyoner|mortadella|\\w*schinken|schinken|bierschinken|aufschnitt|\\w*aufschnitt|presskopf|sulze|\\w*sulze|corned beef|cervelat|bresaola", "Scheibe 15, Stück 50"],
  ["\\w*nuggets?", "Nugget 20, Portion 120"], ["\\w*(wurstchen|wiener|bockwurst|knacker|knackwurst|frankfurter|debrecziner)|hot ?dog", "Stück 70"], ["\\w*bratwurst|currywurst|krakauer|thuringer|rostbratwurst|weisswurst", "Stück 120"], ["nurnberger\\w*", "Stück 25"],
  ["leberwurst|mettwurst|teewurst|\\w*streichwurst|\\w*pastete|mett", "Portion 30, Esslöffel 20, Teelöffel 10"], ["leberkase|fleischkase", "Scheibe 100"], ["\\w*speck|bacon", "Scheibe 15, Würfel 2"],
  ["\\w*schnitzel|cordon bleu|\\w*steak|\\w*kotelett|\\w*filet|\\w*lende|roulade|\\w*rouladen?", "Stück 150, Scheibe 30"], ["\\w*(frikadellen?|bulette|hacksteak|patty|patties|fleischpflanzerl)", "Stück 100"], ["hackfleisch|\\w*hackfleisch|gulasch|\\w*gulasch|geschnetzeltes|gyros|doner\\w*|kebab", "Portion 150, Esslöffel 25"], ["\\w*hack(ballchen|ballen)|kottbullar|ballchen|falafel", "Stück 20"], ["\\w*(flugel|wings)|hahnchenflugel", "Stück 35"], ["\\w*(schenkel|keule)", "Stück 150"], ["\\w*(brust)", "Stück 150, Scheibe 15"], ["\\w*rippchen|spareribs?", "Rippe 40, Portion 250"], ["(?!\\w*gebraten)\\w*braten", "Scheibe 60"],
  ["\\w*fisch", "Filet 125, Portion 150"], ["fond|\\w*fond", "Esslöffel 15, Tasse 200"], ["fischstabchen|\\w*stabchen", "Stück 30"], ["lachs|raucherlachs|\\w*lachs", "Filet 125, Scheibe 25"], ["thunfisch|\\w*hering\\w*|sardinen?|makrele", "Filet 100, Dose 140"], ["garnelen?|krabben?|shrimps?|scampi|\\w*garnele|muscheln?", "Stück 10, Portion 100"], ["sushi|maki|nigiri", "Stück 25"], ["tofu|seitan|tempeh", "Stück 100, Scheibe 40, Würfel 10"],
  // Gerichte
  ["pizza|\\w*pizza|flammkuchen|quiche|lahmacun|calzone", "Stück 120, Packung 350"], ["\\w*burger|\\w*burger\\w*|sandwich|big mac", "Stück 220"], ["\\w*(toast hawaii|sandwich|stulle)", "Stück 150"], ["\\w*suppe|\\w*bruhe|eintopf|\\w*eintopf|bouillon|ramen", "Teller 300, Kelle 120, Tasse 200"], ["\\w*auflauf|lasagne|moussaka|gratin|\\w*gratin|curry|chili con carne|risotto|paella|\\w*pfanne|bolognese|carbonara|ragout|\\w*ragout|frikassee", "Teller 350, Portion 250, Kelle 120"], ["fruhlingsrollen?|sommerrolle", "Stück 60"], ["doner|doner kebab|yufka", "Stück 350"],
  ["kapseln?|tabletten?", "Stück 1"],
]);

/** Übliche Mengen nach dem ersten Buchstaben des Codes im Bundeslebensmittelschlüssel, falls der Name nichts verrät. */
const groups: Record<string, string> = {
  B: "Scheibe 45, Stück 60", C: "Portion 60, Esslöffel 10, Tasse 120", D: "Stück 50", E: "Portion 180, Esslöffel 25", F: "Stück 100, Handvoll 80, Schale 150", G: "Portion 150, Esslöffel 30, Handvoll 50", H: "Portion 100, Esslöffel 20, Handvoll 30",
  K: "Portion 150, Esslöffel 30", M: "Portion 50, Esslöffel 15", N: "Glas 200, Tasse 150, Flasche 500", P: "Glas 100, Flasche 750", Q: "Esslöffel 10, Teelöffel 4", R: "Teelöffel 4, Esslöffel 12, Prise 0.3", S: "Stück 10, Esslöffel 15, Handvoll 30",
  T: "Filet 125, Portion 150", U: "Portion 125, Scheibe 30", V: "Portion 125, Scheibe 30", W: "Scheibe 15, Stück 70", X: "Teller 300, Portion 200, Esslöffel 25", Y: "Teller 300, Portion 200, Esslöffel 25",
};
const SOLID = "Portion 100, Handvoll 30, Esslöffel 15, Teelöffel 5";
const DRINK = "Glas 200, Tasse 150, Flasche 500, Dose 330, Schluck 30";

const toMeasure = (one: string, amount: number, exact = false): Measure => ({ key: one, one, many: plurals[one] ?? one, amount, exact });
const read = (text: string) => text.split(", ").map((part) => {
  const at = part.lastIndexOf(" ");
  return toMeasure(part.slice(0, at), Number(part.slice(at + 1)));
});

/** Im Deutschen entscheidet das letzte Wort: Apfelsaft ist Saft, kein Apfel. Was nach „mit“, „in“ oder einem Komma kommt, beschreibt nur. */
function byName(name: string, strict: boolean): string | undefined {
  const all = fold(name);
  const fixed = leading.find(([pattern]) => all.search(pattern) >= 0);
  if (fixed) return fixed[1];
  const head = all.split(/,|\(| (?:mit|in|im|aus|ohne|und|auf|von|vom|nach|fur|gefullt\w*|a la) /)[0]!;
  // Bei Grundlebensmitteln steht hinter dem Kopf nur die Zubereitung, etwa „ohne Fett“. Dann passt ihre Gruppe besser.
  for (const text of strict ? [head] : [head, all.replace(/ohne \S+|\bfett\w*/g, " ")]) {
    let best: { end: number; length: number; units: string } | undefined;
    for (const [pattern, units] of rules) {
      for (const match of text.matchAll(pattern)) {
        const [end, length] = [match.index + match[0].length, match[0].length];
        // Bei gleichem Treffer gilt die spätere Zeile, sie ist die genauere.
        if (!best || end > best.end || (end === best.end && length >= best.length)) best = { end, length, units };
      }
    }
    if (best) return best.units;
  }
}

/** Einheiten, die als Ganzes gegessen werden. Steht auf der Packung eine ähnliche Größe, gilt die. */
const SINGLE = ["Scheibe", "Riegel", "Keks", "Ei", "Nugget", "Becher", "Dose"];
const VESSEL = /^(Glas|Tasse|Flasche|Dose|Becher|Packung|Esslöffel|Teelöffel|Kelle|Teller|Kugel) /;

type Product = { name: string; unit: "g" | "ml"; /** Nur bei Grundlebensmitteln. */ code?: string; pack?: Pack; /** Je 100 g, unterscheidet trockene von gekochten Nudeln. */ kcal?: number | null };

/** Alle Einheiten für ein Produkt außer g und ml, die naheliegende zuerst. Leer ist die Liste nie. `sure` heißt: Name oder Packung nennen sie, sie ist nicht nur geraten. */
export function measuresFor({ name, unit, code, pack = {}, kcal }: Product): { measures: Measure[]; sure: boolean } {
  const drink = unit === "ml" || pack.drink === true;
  let named = byName(name, code !== undefined);
  // „Orange“ in Millilitern ist ein Saft, keine Frucht.
  if (named && drink && !VESSEL.test(named)) named = undefined;
  if (named && DRY[named] && (kcal == null ? !COOKED.test(fold(name)) : kcal > 220)) named = DRY[named];
  const typical = read(named ?? (drink ? DRINK : (code && groups[code[0]!]) || SOLID));
  const first = typical[0]!;
  const has = (one: string) => typical.some((item) => item.one === one);

  const { piece, total } = pack;
  // Bei Getränken stehen 100 ml oft nur als Bezug für die Nährwerte da.
  const serving = pack.serving === total || (drink && pack.serving === 100) ? undefined : pack.serving;
  const near = (size: number | undefined) => size !== undefined && size >= first.amount * 0.6 && size <= first.amount * 1.6;
  const whole = (size: number) => {
    if (drink) return has("Dose") && size <= (has("Flasche") ? 355 : 600) ? "Dose" : first.one === "Packung" || (named && has("Tasse")) ? "Packung" : "Flasche";
    return typical.find(({ one, amount }) => ["Dose", "Becher", "Tafel", "Tüte"].includes(one) && size <= amount * 2)?.one ?? "Packung";
  };

  const exact: Measure[] = [];
  const add = (one: string, amount: number | undefined) => {
    if (amount && !exact.some((item) => item.one === one || item.amount === amount)) exact.push(toMeasure(one, amount, true));
  };
  if (piece) add(drink ? whole(piece) : near(piece) && SINGLE.includes(first.one) ? first.one : "Stück", piece);
  else if (SINGLE.includes(first.one)) add(first.one, near(serving) && !(first.one === "Becher" && total) ? serving : !serving && first.one !== "Scheibe" && near(total) ? total : undefined);
  if (total) add(whole(total), total);
  add("Portion", serving);

  const rest = typical.filter(({ one }) => !exact.some((item) => item.one === one));
  const leads = exact.length > 0 && (piece !== undefined || exact[0]!.one === first.one || (drink && !named));
  const portion = exact.filter(({ one }) => one === "Portion");
  const list = leads ? [...exact, ...rest]
    : named ? [...typical.map((item) => exact.find(({ one }) => one === item.one) ?? item), ...exact.filter(({ one }) => !has(one))]
      : [...portion, ...exact.filter((item) => !portion.includes(item)), ...rest];
  return { measures: list.slice(0, 6), sure: named !== undefined || leads || portion.length > 0 };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const size = (value: unknown) => {
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && number >= 0.5 && number <= 5000 ? Math.round(number * 10) / 10 : undefined;
};
const scale: Record<string, number> = { liter: 1000, g: 1, gr: 1, ml: 1, cl: 10, dl: 100, kg: 1000, l: 1000 };
const WEIGHT = "(\\d+(?:[.,]\\d+)?)\\s*(kg|gr?|ml|cl|dl|liter|l)(?![a-z])";

/** Packungsangaben von Open Food Facts. Fremde Daten: Was nicht passt, fehlt einfach. `undefined`, wenn gar nichts bleibt. */
export function toPack(product: unknown): Pack | undefined {
  if (!isRecord(product)) return undefined;
  const text = (cleanText(product.quantity) ?? "").toLowerCase();
  const weigh = (match: RegExpExecArray | null, at: number) => (match ? size(Number(match[at]!.replace(",", ".")) * scale[match[at + 1]!]!) : undefined);
  const multi = new RegExp(`(\\d{1,3})\\s*[x×*]\\s*${WEIGHT}`).exec(text);
  const single = new RegExp(WEIGHT).exec(text);
  const each = weigh(multi, 2);
  const times = Number(multi?.[1] ?? 0);
  const total = size(product.product_quantity) ?? (each ? size(each * times) : weigh(single, 1));
  const pieces = Number(/(\d{1,3})\s*(?:stuck|stück|stk|st\.|scheiben|pieces|pcs)/.exec(text)?.[1] ?? 0);
  const piece = each && times > 1 ? each : pieces > 1 && total ? size(total / pieces) : undefined;
  const serving = size(product.serving_quantity);
  const pack: Pack = {
    ...(total && { total }), ...(piece && (!total || piece < total) && { piece }), ...(serving && (!total || serving < total) && { serving }),
    ...(/^(ml|cl|dl|l|liter)$/.test((multi?.[3] ?? single?.[2]) || "") && { drink: true }),
  };
  return Object.keys(pack).length ? pack : undefined;
}

/** So viele Stück, in Zehnteln wie die Tabelle sie speichert. */
export const weightOf = (count: number, { amount }: Measure) => Math.round(count * amount * 10) / 10;
/** Getippte Anzahl, auf Hundertstel. `null`, wenn es keine ist. */
export function parseCount(text: string) {
  const count = toAmount(text, 5000, 2);
  return count !== null && count > 0 ? count : null;
}
/** Wie oft die Einheit in die Menge passt, wenn es ganze oder halbe sind. */
export function countIn(amount: number, measure: Measure) {
  const halves = (amount * 2) / measure.amount;
  return halves >= 1 && halves <= 40 && Math.abs(halves - Math.round(halves)) < 0.001 ? Math.round(halves) / 2 : null;
}
/** „1 Scheibe“, „2,5 Scheiben“, „½ Dose“. */
export const countWords = (count: number, { one, many }: Measure) => `${count === 0.5 ? "½" : count.toLocaleString("de-DE", { maximumFractionDigits: 2 })} ${count <= 1 ? one : many}`;
