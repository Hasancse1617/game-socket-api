
// ----------------- src/lobby.js -----------------
import * as TeenPattiEngine from "./teenpatti.js";
import * as PokerEngine from "./poker.js";

class Lobby {
    constructor(io) {
        this.io = io;
        this.users = new Map();
        this.tables = new Map();

        // sample tables
        this.tables.set("t1", this.createTable("t1", "teenpatti", { boot: 10 }));
        this.tables.set("t2", this.createTable("t2", "poker", { smallBlind: 5, bigBlind: 10 }));
    }

    createUser(id, name, coins = 10000, is_vip = false) {
        return { id, name, avatar: null, coins, is_vip };
    }

    createTable(id, game_type, config) {
        return {
            id,
            game_type,
            state: "WAITING",
            seats: [],
            config,
            pot: 0,
            hand: null,
            turnIndex: 0,
        };
    }
    leaveTable(socket, tableId) {
    const table = this.tables.get(tableId);
    if (!table) return;

    // Remove user from seats
    table.seats = table.seats.filter(s => s.user_id !== socket.userId);

    // Update table for all users
    this.io.to(tableId).emit("table.sync", table);

    // Leave the Socket.IO room
    socket.leave(tableId);

    // Optional: If table is empty, reset it
    if (table.seats.length === 0) {
        table.state = "WAITING";
        table.pot = 0;
        table.turnIndex = 0;
    }
    }
  registerSocket(socket) {
    console.log("User connected", socket.id);

    // Authentication
    socket.on("auth.login", ({ userId, name }) => {
      const user = this.createUser(userId, name);
      this.users.set(userId, user);
      socket.userId = userId;
      socket.emit("auth.success", user);
    });

    // Lobby list
    socket.on("lobby.list", () => {
      socket.emit("lobby.list", Array.from(this.tables.values()));
    });

    // Join table
    socket.on("table.join", ({ tableId }) => {
      const table = this.tables.get(tableId);
      if (!table) return;

      table.seats.push({ user_id: socket.userId, stack: 1000, status: "active" });
      socket.join(tableId);
      this.io.to(tableId).emit("table.sync", table);

      if (table.game_type === "teenpatti" && table.seats.length >= 2) {
        TeenPattiEngine.startRound(this.io, table);
      }
      if (table.game_type === "poker" && table.seats.length >= 2) {
        PokerEngine.startRound(this.io, table);
      }
    });
    socket.on("table.switch", ({ fromTableId, toTableId }) => {
        // Leave old table
        this.leaveTable(socket, fromTableId);

        // Join new table
        const newTable = this.tables.get(toTableId);
        if (!newTable) return;

        newTable.seats.push({ user_id: socket.userId, stack: 1000, status: "active" });
        socket.join(toTableId);
        this.io.to(toTableId).emit("table.sync", newTable);

            // Start game if ready
            if (newTable.game_type === "teenpatti" && newTable.seats.length >= 2) {
                TeenPattiEngine.startRound(this.io, newTable);
            }
            if (newTable.game_type === "poker" && newTable.seats.length >= 2) {
                PokerEngine.startRound(this.io, newTable);
            }
        });
    // Leave table
    socket.on("table.leave", ({ tableId }) => {
    //   socket.leave(tableId);
      this.leaveTable(socket, tableId);
    });

    // Presence ping
    socket.on("presence.ping", () => {
      socket.emit("presence.pong");
    });

    // Teen Patti actions
    socket.on("tp.act.chaal", ({ tableId, amount }) => {
      const table = this.tables.get(tableId);
      if (!table) return;
      TeenPattiEngine.handleAction(this.io, table, socket.userId, "chaal", amount);
    });

    // Poker actions
    socket.on("pk.act.call", ({ tableId, amount }) => {
      const table = this.tables.get(tableId);
      if (!table) return;
      PokerEngine.handleAction(this.io, table, socket.userId, "call", amount);
    });

    socket.on("disconnect", () => {
      console.log("User disconnected", socket.id);
    });
  }
}

export default Lobby;






