// ----------------- src/lobby.js -----------------
import * as TeenPattiEngine from "./teenpatti.js";
import * as PokerEngine from "./poker.js";

class Lobby {
    constructor(io) {
        this.io = io;
        this.users = new Map();
        this.tables = new Map();
    }

    createUser(id, name, coins, is_vip = false) {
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
            maxSeats: 5,
        };
    }

    findOrCreateTable(game_type, user) {
        let config;

        if (game_type === "teenpatti") {
            // Decide boot value based on user coins
            if (user.coins < 5000) {
                config = { boot: 10 };
            } else if (user.coins < 20000) {
                config = { boot: 50 };
            } else {
                config = { boot: 100 };
            }
        }

        if (game_type === "poker") {
            // Decide blind levels
            if (user.coins < 10000) {
                config = { smallBlind: 5, bigBlind: 10 };
            } else if (user.coins < 50000) {
                config = { smallBlind: 25, bigBlind: 50 };
            } else {
                config = { smallBlind: 100, bigBlind: 200 };
            }
        }

        // Find an available table with same game_type + same config
        for (let table of this.tables.values()) {
            if (
                table.game_type === game_type &&
                JSON.stringify(table.config) === JSON.stringify(config) &&
                table.seats.length < table.maxSeats
            ) {
                return table; // Reuse table
            }
        }

        // Otherwise create a new one
        const tableId = `${game_type}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        const newTable = this.createTable(tableId, game_type, config);
        this.tables.set(tableId, newTable);
        return newTable;
    }

    leaveTable(socket, tableId) {
        const table = this.tables.get(tableId);
        if (!table) return;

        table.seats = table.seats.filter(s => s.user_id !== socket.userId);

        this.io.to(tableId).emit("table.sync", table);
        socket.leave(tableId);

        if (table.seats.length === 0) {
            table.state = "WAITING";
            table.pot = 0;
            table.turnIndex = 0;
        }
    }

    registerSocket(socket) {
        console.log("User connected", socket.id);

        // Authentication
        socket.on("auth.login", ({ userId, name, coins }) => {
            const user = this.createUser(userId, name, coins);
            
            this.users.set(userId, user);
            socket.userId = userId;
            socket.emit("auth.success", user);
        });

        // Lobby list
        socket.on("lobby.list", () => {
            socket.emit("lobby.list", Array.from(this.tables.values()));
        });

        // Auto matchmaking join
        socket.on("table.join", ({ game_type, coins }) => {
            const user = this.users.get(socket.userId);
            
            if (!user) {
                socket.emit("error", { message: "User not authenticated" });
                return;
            }

            const table = this.findOrCreateTable(game_type, user);

            if (table.seats.some(s => s.user_id === socket.userId)) {
                socket.emit("error", { message: "Already seated at this table" });
                return;
            }

            table.seats.push({ user_id: socket.userId, stack: user.coins, status: "active" });
            socket.join(table.id);
            this.io.to(table.id).emit("table.sync", table);

            // Start game if ready
            if (table.game_type === "teenpatti" && table.seats.length >= 2) {
                TeenPattiEngine.startRound(this.io, table);
            }
            if (table.game_type === "poker" && table.seats.length >= 2) {
                PokerEngine.startRound(this.io, table);
            }
        });

        // Switch tables
        socket.on("table.switch", ({ fromTableId, game_type }) => {
            this.leaveTable(socket, fromTableId);

            const user = this.users.get(socket.userId);
            if (!user) return;

            const newTable = this.findOrCreateTable(game_type, user);
            newTable.seats.push({ user_id: socket.userId, stack: user.coins, status: "active" });
            socket.join(newTable.id);
            this.io.to(newTable.id).emit("table.sync", newTable);

            if (newTable.game_type === "teenpatti" && newTable.seats.length >= 2) {
                TeenPattiEngine.startRound(this.io, newTable);
            }
            if (newTable.game_type === "poker" && newTable.seats.length >= 2) {
                PokerEngine.startRound(this.io, newTable);
            }
        });

        // Leave table
        socket.on("table.leave", ({ tableId }) => {
            this.leaveTable(socket, tableId);
        });

        // Presence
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
