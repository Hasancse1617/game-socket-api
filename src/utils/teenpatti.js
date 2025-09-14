// ----------------- src/teenpatti.js -----------------
function startRound(io, table) {
  table.state = "COUNTDOWN";
  io.to(table.id).emit("tp.round.start", { tableId: table.id });

  setTimeout(() => {
    table.state = "COLLECT_BOOT";
    table.pot = table.config.boot * table.seats.length;
    table.seats.forEach((s) => (s.stack -= table.config.boot));
    io.to(table.id).emit("tp.boot.collected", { pot: table.pot });

    table.state = "DEAL";
    io.to(table.id).emit("tp.deal", { cards: "[hidden]" });

    table.state = "TURN_LOOP";
    nextTurn(io, table);
  }, 2000);
}

function nextTurn(io, table) {
  const current = table.seats[table.turnIndex % table.seats.length];
  io.to(table.id).emit("tp.turn", { seatId: current.user_id });
}

function handleAction(io, table, userId, action, amount) {
  table.pot += amount;
  io.to(table.id).emit("tp.action", { userId, action, amount });
  table.turnIndex++;
  nextTurn(io, table);
}

export { startRound, handleAction };