import { writeFileSync } from "node:fs";
import type { QuestionType } from "../types";

type QuizSource = {
	idPrefix: string;
	game: string;
	apiUrl: string;
	parseQuestionLine: (line: string) => string | undefined;
	skippedSections: string[];
};

type ParsedQuestion = {
	question: string;
	answers: string[];
	correctAnswers: string[];
};

const LINE_BREAK = /<br ?\/?>/g;
const OUTPUT_FILE =new URL("../data/questions.json", import.meta.url);
const USER_AGENT = "furnace-fun-quiz-scraper/1.0";

const wikitextApiUrl = (wikiApi: string, page: string) =>
	`${wikiApi}?action=parse&page=${encodeURIComponent(
		page
	)}&prop=wikitext&format=json&formatversion=2`;

const SOURCES: QuizSource[] = [
	{
		idPrefix: "BK",
		game: "Banjo-Kazooie",
		apiUrl: wikitextApiUrl(
			"https://strategywiki.org/w/api.php",
			"Banjo-Kazooie/Grunty's_Furnace_Fun"
		),
		parseQuestionLine: (line) => line.match(/^\|([^-}=][^=]*\?)$/)?.[1],
		skippedSections: [],
	},
	{
		idPrefix: "BT",
		game: "Banjo-Tooie",
		apiUrl: wikitextApiUrl(
			"https://banjokazooie.fandom.com/api.php",
			"List_of_Questions_From_Tower_of_Tragedy"
		),
		parseQuestionLine: (line) =>
			line.replace(LINE_BREAK, "").match(/^'''(.+\?)'''$/)?.[1],
		skippedSections: ["Picture-Based"],
	},
];

const ANSWER_LINE = /^\*?([xo])\s*-\s*(.+)$/i;
const SECTION_HEADING = /^=+\s*(.+?)\s*=+$/;

const cleanWikitext = (text: string) =>
	text
		.replace(LINE_BREAK, "")
		.replace(/\s*\(''.*?''\)/g, "")
		.replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, "$1")
		.replace(/\{\{([^}|]+)\}\}/g, "$1")
		.replace(/'{2,}/g, "")
		.replace(/&nbsp;/g, " ")
		.replace(/^"|"$/g, "")
		.trim();

const isValidQuestion = ({ question, answers, correctAnswers }: ParsedQuestion) =>
	question.endsWith("?") &&
	answers.length >= 2 &&
	answers.every(Boolean) &&
	new Set(answers).size === answers.length &&
	correctAnswers.length === 1;

const parseQuiz = (wikitext: string, source: QuizSource): ParsedQuestion[] => {
	const questions: ParsedQuestion[] = [];
	let isInSkippedSection = false;

	for (const rawLine of wikitext.split("\n")) {
		const line = rawLine.trim();
		const heading = line.match(SECTION_HEADING)?.[1];
		if (heading) {
			isInSkippedSection = source.skippedSections.some((section) =>
				heading.includes(section)
			);
			continue;
		}
		if (isInSkippedSection) continue;

		const questionText = source.parseQuestionLine(line);
		if (questionText) {
			questions.push({
				question: cleanWikitext(questionText),
				answers: [],
				correctAnswers: [],
			});
			continue;
		}

		const answerMatch = line.match(ANSWER_LINE);
		const currentQuestion = questions[questions.length - 1];
		if (answerMatch && currentQuestion) {
			const [, mark, answerText] = answerMatch;
			const answer = cleanWikitext(answerText);
			currentQuestion.answers.push(answer);
			if (mark.toLowerCase() === "o") currentQuestion.correctAnswers.push(answer);
		}
	}

	return questions;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null;

const readWikitext = (body: unknown) =>
	isRecord(body) && isRecord(body.parse) && typeof body.parse.wikitext === "string"
		? body.parse.wikitext
		: undefined;

const fetchWikitext = async (apiUrl: string) => {
	const response = await fetch(apiUrl, {
		headers: { "User-Agent": USER_AGENT },
	});
	if (!response.ok) {
		throw new Error(`${apiUrl} returned ${response.status}`);
	}
	const wikitext = readWikitext(await response.json());
	if (!wikitext) {
		throw new Error(`${apiUrl} returned no wikitext`);
	}
	return wikitext;
};

const scrapeSource = async (source: QuizSource): Promise<QuestionType[]> => {
	const parsedQuestions = parseQuiz(await fetchWikitext(source.apiUrl), source);
	const validQuestions = parsedQuestions.filter(isValidQuestion);
	const rejectedQuestions = parsedQuestions.filter(
		(question) => !isValidQuestion(question)
	);

	rejectedQuestions.forEach(({ question }) =>
		console.warn(`[${source.idPrefix}] skipped: ${question}`)
	);
	if (validQuestions.length === 0) {
		throw new Error(`${source.game}: no valid questions parsed`);
	}
	console.log(
		`[${source.idPrefix}] ${validQuestions.length} questions, ${rejectedQuestions.length} skipped`
	);

	return validQuestions.map(({ question, answers, correctAnswers }, idx) => ({
		id: `${source.idPrefix}-${idx}`,
		game: source.game,
		question,
		answers,
		correctAnswer: correctAnswers[0],
		questionType: "general",
	}));
};

const main = async () => {
	const questionsPerSource = await Promise.all(SOURCES.map(scrapeSource));
	writeFileSync(
		OUTPUT_FILE,
		`${JSON.stringify(questionsPerSource.flat(), null, "\t")}\n`
	);
	console.log(`Wrote ${OUTPUT_FILE.pathname}`);
};

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
