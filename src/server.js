import express from "express";
import http from "http";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { createClient } from "redis";


import Lobby from "./utils/lobby.js";


(async () => {
    const app = express();
    const server = http.createServer(app);
    const io = new Server(server, { cors: { origin: "*" } });


    // Redis pub/sub clients for Socket.IO scaling
    const pubClient = createClient({ url: "redis://localhost:6379" });
    const subClient = pubClient.duplicate();
    await pubClient.connect();
    await subClient.connect();


    io.adapter(createAdapter(pubClient, subClient));


    // Initialize Lobby Manager
    const lobby = new Lobby(io);


    io.on("connection", (socket) => {
        lobby.registerSocket(socket);
    });

    server.listen(3002, () => {
        console.log("Teen Patti & Poker server running on port 3002 (Redis scaling enabled)");
    });
})();