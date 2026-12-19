"use strict";

// Сервер «Сырного атласа»: общие голоса и оценки для всех посетителей.
// Запуск: npm start. Данные хранятся в SQLite-базе cheese.db рядом с сервером.

const express = require("express");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "website")));

// CHEESE_DB позволяет вынести базу на постоянный диск при деплое.
const DB_FILE = process.env.CHEESE_DB || path.join(__dirname, "cheese.db");
const db = new DatabaseSync(DB_FILE);
db.exec("PRAGMA journal_mode = WAL;");

db.exec(`
  CREATE TABLE IF NOT EXISTS votes (
    date TEXT NOT NULL,
    cheese_id TEXT NOT NULL,
    voter_id TEXT NOT NULL,
    PRIMARY KEY (date, voter_id)
  );
  CREATE TABLE IF NOT EXISTS ratings (
    cheese_id TEXT NOT NULL,
    voter_id TEXT NOT NULL,
    stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
    PRIMARY KEY (cheese_id, voter_id)
  );
`);

const voteCounts = db.prepare("SELECT cheese_id, COUNT(*) AS n FROM votes WHERE date = ? GROUP BY cheese_id");
const myVote = db.prepare("SELECT cheese_id FROM votes WHERE date = ? AND voter_id = ?");
const insertVote = db.prepare("INSERT INTO votes (date, cheese_id, voter_id) VALUES (?, ?, ?)");
const allRatings = db.prepare("SELECT cheese_id, SUM(stars) AS sum, COUNT(*) AS count FROM ratings GROUP BY cheese_id");
const upsertRating = db.prepare(`
  INSERT INTO ratings (cheese_id, voter_id, stars) VALUES (?, ?, ?)
  ON CONFLICT (cheese_id, voter_id) DO UPDATE SET stars = excluded.stars
`);
const cheeseRatings = db.prepare("SELECT SUM(stars) AS sum, COUNT(*) AS count FROM ratings WHERE cheese_id = ?");

function countsToObject(rows) {
  const result = {};
  rows.forEach((row) => { result[row.cheese_id] = row.n; });
  return result;
}

// --- голоса за сыр дня -------------------------------------------------

app.get("/api/votes/:date", (req, res) => {
  res.json(countsToObject(voteCounts.all(req.params.date)));
});

// Один голос в день на посетителя (по анонимному voterId).
app.post("/api/votes", (req, res) => {
  const { date, cheeseId, voterId } = req.body || {};
  if (!date || !cheeseId || !voterId) {
    return res.status(400).json({ error: "Нужны date, cheeseId и voterId" });
  }
  const existing = myVote.get(date, voterId);
  if (existing) {
    return res.status(409).json({
      error: "Вы уже голосовали сегодня",
      myVote: existing.cheese_id,
      votes: countsToObject(voteCounts.all(date)),
    });
  }
  insertVote.run(date, cheeseId, voterId);
  res.json({ votes: countsToObject(voteCounts.all(date)), myVote: cheeseId });
});

// --- оценки сыров ------------------------------------------------------

app.get("/api/ratings", (_req, res) => {
  const result = {};
  allRatings.all().forEach((row) => {
    result[row.cheese_id] = {
      sum: row.sum,
      count: row.count,
      average: Math.round(row.sum / row.count * 10) / 10,
    };
  });
  res.json(result);
});

// Одна оценка на сыр от посетителя (можно изменить своё мнение).
app.post("/api/ratings", (req, res) => {
  const { cheeseId, stars, voterId } = req.body || {};
  if (!cheeseId || !voterId || !Number.isInteger(stars) || stars < 1 || stars > 5) {
    return res.status(400).json({ error: "Нужны cheeseId, voterId и stars от 1 до 5" });
  }
  upsertRating.run(cheeseId, voterId, stars);
  const totals = cheeseRatings.get(cheeseId);
  res.json({
    sum: totals.sum,
    count: totals.count,
    average: Math.round(totals.sum / totals.count * 10) / 10,
    myRating: stars,
  });
});

// Любой другой путь - отдаём страницы сайта.
app.use((_req, res) => {
  res.sendFile(path.join(__dirname, "..", "website", "index.html"));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log("Сырный атлас запущен: http://localhost:" + PORT);
});
