import express from "express";

const app = express();

app.use(express.json());

app.get("/health", (req, res) => {
    res.json({status: "ok",message: "Backend mst chl rha"});
});

export default app;