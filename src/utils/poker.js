// ----------------- src/poker.js -----------------
function startRound(io, table) {
  table.state = "BLINDS";
  io.to(table.id).emit("pk.round.start", { tableId: table.id });

  const sb = table.config.smallBlind;
  const bb = table.config.bigBlind;
  table.pot += sb + bb;
  io.to(table.id).emit("pk.blinds.collected", { sb, bb, pot: table.pot });

  table.state = "PRE_FLOP";
  io.to(table.id).emit("pk.deal", { cards: "[hole cards]" });

  nextTurn(io, table);
}

function nextTurn(io, table) {
  const current = table.seats[table.turnIndex % table.seats.length];
  io.to(table.id).emit("pk.turn", { seatId: current.user_id });
}

function handleAction(io, table, userId, action, amount) {
  table.pot += amount;
  io.to(table.id).emit("pk.action", { userId, action, amount });
  table.turnIndex++;
  nextTurn(io, table);
}

export { startRound, handleAction };