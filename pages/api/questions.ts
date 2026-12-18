import type { NextApiRequest, NextApiResponse } from "next";
import NextCors from "nextjs-cors";
import scrapedQuestions from "../../data/questions.json";
import visualQuestionsData from "./visual-questions.json";

export type StringifiedData = {
	questions: string;
};

const visualQuestions = visualQuestionsData.map((question, idx) => ({
	...question,
	id: `VS-${idx}`,
	questionType: "visual",
}));

const allQuestions = JSON.stringify([...scrapedQuestions, ...visualQuestions]);

export default async function handler(
	req: NextApiRequest,
	res: NextApiResponse<StringifiedData>
) {
	await NextCors(req, res, {
		methods: ["GET", "POST"],
		origin: "*",
		optionsSuccessStatus: 200, // some legacy browsers (IE11, various SmartTVs) choke on 204
	});

	return res.status(200).json({ questions: allQuestions });
}
