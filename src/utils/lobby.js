// ----------------- src/lobby.js -----------------
import * as TeenPattiEngine from "./teenpatti.js";
import * as PokerEngine from "./poker.js";

class Lobby {
    constructor(io) {
        this.io = io;
        this.users = new Map();
        this.tables = new Map();

        // Config arrays for different games based on coins
        this.gameConfigs = {
            teenpatti: [
                { minCoins: 0, maxCoins: 4999, config: { boot_amount: 10, max_blinds: 4, chaal_limit: 100, pot_limit: 500 } },
                { minCoins: 5000, maxCoins: 19999, config: { boot_amount: 50, max_blinds: 6, chaal_limit: 500, pot_limit: 2000 } },
                { minCoins: 20000, maxCoins: Infinity, config: { boot_amount: 100, max_blinds: 8, chaal_limit: 1000, pot_limit: 5000 } },
            ],
            poker: [
                { minCoins: 0, maxCoins: 9999, config: { smallBlind: 5, bigBlind: 10, max_blinds: 4, pot_limit: 2000 } },
                { minCoins: 10000, maxCoins: 49999, config: { smallBlind: 25, bigBlind: 50, max_blinds: 6, pot_limit: 10000 } },
                { minCoins: 50000, maxCoins: Infinity, config: { smallBlind: 100, bigBlind: 200, max_blinds: 8, pot_limit: 50000 } },
            ]
        };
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

    // Get config based on game type and user coins
    getConfig(game_type, coins) {
        const configs = this.gameConfigs[game_type] || [];
        return configs.find(cfg => coins >= cfg.minCoins && coins <= cfg.maxCoins)?.config;
    }

    // Find existing table or create a new one
    findOrCreateTable(game_type, user) {
        const config = this.getConfig(game_type, user.coins);

        if (!config) throw new Error("No config found for user coins");

        // Try to find a matching table
        for (let table of this.tables.values()) {
            if (
                table.game_type === game_type &&
                JSON.stringify(table.config) === JSON.stringify(config) &&
                table.seats.length < table.maxSeats
            ) {
                return table;
            }
        }

        // Otherwise create a new table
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
            if (!user) return socket.emit("error", { message: "User not authenticated" });

            user.coins = coins;
            this.users.set(socket.userId, user);

            const table = this.findOrCreateTable(game_type, user);

            if (table.seats.some(s => s.user_id === socket.userId)) {
                return socket.emit("error", { message: "Already seated at this table" });
            }

            table.seats.push({ user_id: socket.userId, stack: user.coins, status: "active" });
            socket.join(table.id);
            this.io.to(table.id).emit("table.sync", table);

            // Start game if enough players
            if (table.seats.length >= 2) {
                if (table.game_type === "teenpatti") TeenPattiEngine.startRound(this.io, table);
                if (table.game_type === "poker") PokerEngine.startRound(this.io, table);
            }
        });

        // Switch tables
        socket.on("table.switch", ({ fromTableId, game_type, coins }) => {
            this.leaveTable(socket, fromTableId);

            const user = this.users.get(socket.userId);
            if (!user) return;

            user.coins = coins;
            this.users.set(socket.userId, user);

            const newTable = this.findOrCreateTable(game_type, user);
            newTable.seats.push({ user_id: socket.userId, stack: user.coins, status: "active" });
            socket.join(newTable.id);
            this.io.to(newTable.id).emit("table.sync", newTable);

            if (newTable.seats.length >= 2) {
                if (newTable.game_type === "teenpatti") TeenPattiEngine.startRound(this.io, newTable);
                if (newTable.game_type === "poker") PokerEngine.startRound(this.io, newTable);
            }
        });

        // Leave table
        socket.on("table.leave", ({ tableId }) => this.leaveTable(socket, tableId));

        // Presence ping
        socket.on("presence.ping", () => socket.emit("presence.pong"));

        // Game actions
        socket.on("tp.act.chaal", ({ tableId, amount }) => {
            const table = this.tables.get(tableId);
            if (!table) return;
            TeenPattiEngine.handleAction(this.io, table, socket.userId, "chaal", amount);
        });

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
