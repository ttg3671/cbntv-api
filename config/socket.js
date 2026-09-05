import { createRequire } from "module";
import logger from "../libs/logger.js";
import dbConnectionPromise from "./db.js";
import { corsOptions } from "./corsOptions.js";

const require = createRequire(import.meta.url);
const deviceToSocketMap = new Map();
let io;

const socketIO = {
    init: httpServer => {
        io = require('socket.io')(httpServer, {
            cors: {
                ...corsOptions
            }
        });
        
        io.on('connection', async (socket) => {
            const dbConnection = await dbConnectionPromise;

            socket.on('register', async ({ deviceID }) => {
                try {
                    // Get the user_id associated with this device
                    const [[deviceData]] = await dbConnection.query(
                        "SELECT user_id FROM user_devices WHERE device_id = ? LIMIT 1",
                        [deviceID]
                    );

                    if (!deviceData) {
                        return socket.emit("error", { message: "Invalid device." });
                    }

                    const userID = deviceData.user_id;

                    // 1. Map deviceID for direct targeting
                    deviceToSocketMap.set(deviceID, socket.id);
                    
                    // 2. Join a ROOM for this specific device
                    socket.join(`device:${deviceID}`);
                    
                    // 3. Join a ROOM for the entire USER (Multi-device targeting)
                    // This allows sending messages to ALL devices owned by this user
                    socket.join(`user:${userID}`);

                    logger.info(`Device registered: ${deviceID} for User: ${userID}`);
                    socket.emit("registered", { status: "success", userID });

                } catch (err) {
                    logger.error("Failed to register device socket:", err);
                    socket.emit("error", { message: "Failed to register device." });
                }
            });

            socket.on('disconnect', () => {
                for (const [deviceID, socketId] of deviceToSocketMap.entries()) {
                    if (socketId === socket.id) {
                        deviceToSocketMap.delete(deviceID);
                        break;
                    }
                }
            });
        });
        
        return io;
    },
    
    getIO: () => {
        if (!io) {
            throw new Error("Socket.io not initialized!");
        }
        return io;
    },

    /**
     * Send message to all devices of a specific user
     * @param {string} userID 
     * @param {string} event 
     * @param {any} data 
     */
    emitToUser: (userID, event, data) => {
        if (!io) return;
        io.to(`user:${userID}`).emit(event, data);
    },

    /**
     * Send message to a specific device
     * @param {string} deviceID 
     * @param {string} event 
     * @param {any} data 
     */
    emitToDevice: (deviceID, event, data) => {
        if (!io) return;
        io.to(`device:${deviceID}`).emit(event, data);
    }
};

export default socketIO;
export { deviceToSocketMap };
