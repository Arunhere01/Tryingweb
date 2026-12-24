const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = 3000;

// ================================
// MIDDLEWARE
// ================================

app.use(express.json());

app.use((req, res, next) => {
    const timestamp = new Date().toISOString();

    console.log(
        `[${timestamp}] ${req.method} ${req.url}`
    );

    next();
});

// ================================
// DATABASE CONFIGURATION
// ================================

const DB_PATH = path.join(__dirname, "database.json");

const defaultDatabase = {
    tasks: [],
    activity: []
};

// Initialize database if missing
function initializeDatabase() {
    if (!fs.existsSync(DB_PATH)) {
        fs.writeFileSync(
            DB_PATH,
            JSON.stringify(defaultDatabase, null, 4)
        );

        console.log("Database initialized");
    }
}

// Read database
function readDatabase() {
    try {
        const data = fs.readFileSync(DB_PATH, "utf8");
        return JSON.parse(data);
    } catch (error) {
        console.error("Database reading failed:", error.message);

        throw new Error("Unable to read database");
    }
}

// Save database
function saveDatabase(database) {
    try {
        fs.writeFileSync(
            DB_PATH,
            JSON.stringify(database, null, 4)
        );
    } catch (error) {
        console.error("Database saving failed:", error.message);

        throw new Error("Unable to save database");
    }
}

initializeDatabase();

// ================================
// UTILITY FUNCTIONS
// ================================

function generateId() {
    return crypto.randomUUID();
}

function getCurrentTime() {
    return new Date().toISOString();
}

function calculateProgress(tasks) {
    if (tasks.length === 0) {
        return 0;
    }

    const completed = tasks.filter(
        task => task.completed
    ).length;

    return Math.round(
        (completed / tasks.length) * 100
    );
}

function logActivity(database, action, taskId) {
    database.activity.push({
        id: generateId(),
        action,
        taskId,
        timestamp: getCurrentTime()
    });
}

// ================================
// VALIDATION
// ================================

const validPriorities = ["low", "medium", "high"];

function validateTask(data) {
    const errors = [];

    if (
        typeof data.title !== "string" ||
        data.title.trim().length < 3
    ) {
        errors.push(
            "Title must contain at least 3 characters"
        );
    }

    if (
        data.description !== undefined &&
        typeof data.description !== "string"
    ) {
        errors.push(
            "Description must be a string"
        );
    }

    if (
        data.priority !== undefined &&
        !validPriorities.includes(data.priority)
    ) {
        errors.push(
            "Priority must be low, medium or high"
        );
    }

    if (
        data.tags !== undefined &&
        (
            !Array.isArray(data.tags) ||
            !data.tags.every(
                tag => typeof tag === "string"
            )
        )
    ) {
        errors.push(
            "Tags must be an array of strings"
        );
    }

    return errors;
}

// ================================
// HOME ROUTE
// ================================

app.get("/", (req, res) => {
    res.json({
        application: "Task Management API",
        version: "1.0.0",
        status: "running",
        endpoints: {
            tasks: "/api/tasks",
            statistics: "/api/statistics",
            activity: "/api/activity"
        }
    });
});

// ================================
// CREATE TASK
// ================================

app.post("/api/tasks", (req, res, next) => {
    try {
        const errors = validateTask(req.body);

        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                errors
            });
        }

        const database = readDatabase();

        const task = {
            id: generateId(),
            title: req.body.title.trim(),
            description: req.body.description || "",
            priority: req.body.priority || "medium",
            tags: req.body.tags || [],
            completed: false,
            createdAt: getCurrentTime(),
            updatedAt: getCurrentTime()
        };

        database.tasks.push(task);

        logActivity(
            database,
            "TASK_CREATED",
            task.id
        );

        saveDatabase(database);

        res.status(201).json({
            success: true,
            message: "Task created successfully",
            task
        });
    } catch (error) {
        next(error);
    }
});

// ================================
// GET ALL TASKS
// Supports search, filtering and sorting
// ================================

app.get("/api/tasks", (req, res, next) => {
    try {
        const database = readDatabase();

        let tasks = [...database.tasks];

        const {
            search,
            priority,
            completed,
            tag,
            sort
        } = req.query;

        // Search by title or description
        if (search) {
            const keyword = search.toLowerCase();

            tasks = tasks.filter(task =>
                task.title.toLowerCase().includes(keyword) ||
                task.description.toLowerCase().includes(keyword)
            );
        }

        // Filter by priority
        if (priority) {
            tasks = tasks.filter(
                task => task.priority === priority
            );
        }

        // Filter by completion status
        if (completed !== undefined) {
            tasks = tasks.filter(
                task =>
                    task.completed === (completed === "true")
            );
        }

        // Filter by tag
        if (tag) {
            tasks = tasks.filter(
                task => task.tags.includes(tag)
            );
        }

        // Sort by creation date
        if (sort === "oldest") {
            tasks.sort(
                (a, b) =>
                    new Date(a.createdAt) -
                    new Date(b.createdAt)
            );
        }

        if (sort === "newest") {
            tasks.sort(
                (a, b) =>
                    new Date(b.createdAt) -
                    new Date(a.createdAt)
            );
        }

        // Custom priority sorting
        if (sort === "priority") {
            const rank = {
                high: 3,
                medium: 2,
                low: 1
            };

            tasks.sort(
                (a, b) =>
                    rank[b.priority] -
                    rank[a.priority]
            );
        }

        res.json({
            success: true,
            count: tasks.length,
            tasks
        });
    } catch (error) {
        next(error);
    }
});

// ================================
// GET INDIVIDUAL TASK
// ================================

app.get("/api/tasks/:id", (req, res, next) => {
    try {
        const database = readDatabase();

        const task = database.tasks.find(
            task => task.id === req.params.id
        );

        if (!task) {
            return res.status(404).json({
                success: false,
                message: "Task not found"
            });
        }

        res.json({
            success: true,
            task
        });
    } catch (error) {
        next(error);
    }
});

// ================================
// UPDATE TASK
// ================================

app.patch("/api/tasks/:id", (req, res, next) => {
    try {
        const database = readDatabase();

        const task = database.tasks.find(
            task => task.id === req.params.id
        );

        if (!task) {
            return res.status(404).json({
                success: false,
                message: "Task not found"
            });
        }

        const updatedData = {
            ...task,
            ...req.body
        };

        const errors = validateTask(updatedData);

        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                errors
            });
        }

        // Only allow explicitly supported fields
        const allowedFields = [
            "title",
            "description",
            "priority",
            "tags"
        ];

        allowedFields.forEach(field => {
            if (req.body[field] !== undefined) {
                task[field] = req.body[field];
            }
        });

        task.title = task.title.trim();
        task.updatedAt = getCurrentTime();

        logActivity(
            database,
            "TASK_UPDATED",
            task.id
        );

        saveDatabase(database);

        res.json({
            success: true,
            message: "Task updated successfully",
            task
        });
    } catch (error) {
        next(error);
    }
});

// ================================
// TOGGLE TASK COMPLETION
// ================================

app.patch("/api/tasks/:id/toggle", (req, res, next) => {
    try {
        const database = readDatabase();

        const task = database.tasks.find(
            task => task.id === req.params.id
        );

        if (!task) {
            return res.status(404).json({
                success: false,
                message: "Task not found"
            });
        }

        task.completed = !task.completed;
        task.updatedAt = getCurrentTime();

        logActivity(
            database,
            task.completed
                ? "TASK_COMPLETED"
                : "TASK_REOPENED",
            task.id
        );

        saveDatabase(database);

        res.json({
            success: true,
            completed: task.completed,
            task
        });
    } catch (error) {
        next(error);
    }
});

// ================================
// BULK DELETE COMPLETED TASKS
// ================================

// Registered before the parameterized DELETE route
app.delete("/api/tasks/completed", (req, res, next) => {
    try {
        const database = readDatabase();

        const originalCount = database.tasks.length;

        database.tasks = database.tasks.filter(
            task => !task.completed
        );

        const deletedCount =
            originalCount - database.tasks.length;

        logActivity(
            database,
            "BULK_DELETE_COMPLETED",
            null
        );

        saveDatabase(database);

        res.json({
            success: true,
            deletedCount,
            remainingTasks: database.tasks.length
        });
    } catch (error) {
        next(error);
    }
});

// ================================
// DELETE INDIVIDUAL TASK
// ================================

app.delete("/api/tasks/:id", (req, res, next) => {
    try {
        const database = readDatabase();

        const index = database.tasks.findIndex(
            task => task.id === req.params.id
        );

        if (index === -1) {
            return res.status(404).json({
                success: false,
                message: "Task not found"
            });
        }

        const deletedTask = database.tasks[index];

        database.tasks.splice(index, 1);

        logActivity(
            database,
            "TASK_DELETED",
            deletedTask.id
        );

        saveDatabase(database);

        res.json({
            success: true,
            message: "Task deleted successfully",
            deletedTask
        });
    } catch (error) {
        next(error);
    }
});

// ================================
// TASK STATISTICS
// ================================

app.get("/api/statistics", (req, res, next) => {
    try {
        const database = readDatabase();
        const tasks = database.tasks;

        const completed = tasks.filter(
            task => task.completed
        ).length;

        const pending = tasks.length - completed;

        const priorities = {
            low: 0,
            medium: 0,
            high: 0
        };

        const tagFrequency = {};

        tasks.forEach(task => {
            priorities[task.priority]++;

            task.tags.forEach(tag => {
                tagFrequency[tag] =
                    (tagFrequency[tag] || 0) + 1;
            });
        });

        res.json({
            success: true,
            statistics: {
                totalTasks: tasks.length,
                completedTasks: completed,
                pendingTasks: pending,
                completionPercentage:
                    calculateProgress(tasks),
                priorities,
                tagFrequency,
                totalActivities:
                    database.activity.length
            }
        });
    } catch (error) {
        next(error);
    }
});

// ================================
// ACTIVITY HISTORY
// ================================

app.get("/api/activity", (req, res, next) => {
    try {
        const database = readDatabase();

        const limit = Math.min(
            Math.max(Number(req.query.limit) || 10, 1),
            100
        );

        const recentActivity = database.activity
            .slice()
            .reverse()
            .slice(0, limit);

        res.json({
            success: true,
            count: recentActivity.length,
            activity: recentActivity
        });
    } catch (error) {
        next(error);
    }
});

// ================================
// ROUTE NOT FOUND
// ================================

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "Requested endpoint does not exist"
    });
});

// ================================
// GLOBAL ERROR HANDLER
// ================================

app.use((error, req, res, next) => {
    console.error(error.stack);

    if (error.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            message: "Invalid JSON request body"
        });
    }

    res.status(500).json({
        success: false,
        message: "Internal server error"
    });
});

// ================================
// START SERVER
// ================================

app.listen(PORT, () => {
    console.log("================================");
    console.log("Task Management Server Started");
    console.log(`Port: ${PORT}`);
    console.log(`URL: http://localhost:${PORT}`);
    console.log("================================");
});