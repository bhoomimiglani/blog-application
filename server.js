const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const cookieParser = require("cookie-parser");
require('dotenv').config();
const cloudinary = require('cloudinary').v2;
const { CloudinaryStorage } = require('multer-storage-cloudinary');

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use("/uploads", express.static("uploads"));
app.use(express.static(path.join(__dirname, 'public')));
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

mongoose.connect(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/blogApp");

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: 'blog-app-uploads',
    allowed_formats: ['jpg', 'png', 'jpeg', 'webp', 'gif']
  },
});
const upload = multer({ storage });

const User = mongoose.model("User", {
  name: String,
  email: String,
  password: String
});

const Post = mongoose.model("Post", {
  title: String,
  content: String,
  image: String,
  author: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  likes: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }]
});

const Comment = mongoose.model("Comment", {
  content: String,
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  post: { type: mongoose.Schema.Types.ObjectId, ref: "Post" }
});

const isLoggedIn = (req, res, next) => {
  const token = req.cookies.token;
  if (!token) return res.redirect("/login");
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET || "SecretKey");
    next();
  } catch {
    res.redirect("/login");
  }
};

app.get("/", async (req, res) => {
  const posts = await Post.find().populate("author");
  res.render("index", { posts });
});

app.get("/create", isLoggedIn, (req, res) => {
  res.render("create-post");
});

app.post("/create", isLoggedIn, upload.single("image"), async (req, res) => {
  await Post.create({
    title: req.body.title,
    content: req.body.content,
    image: req.file ? req.file.path : null,
    author: req.user.id
  });
  res.redirect("/");
});

app.get("/register", (req, res) => {
  res.render("register");
});

app.post("/register", async (req, res) => {
  const hashpwd = await bcrypt.hash(req.body.password, 10);
  await User.create({
    name: req.body.name,
    email: req.body.email,
    password: hashpwd
  });
  res.redirect("/login");
});

app.get("/login", (req, res) => {
  res.render("login");
});

app.post("/login", async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  if (!user) return res.send("user not found");

  const ok = await bcrypt.compare(req.body.password, user.password);
  if (!ok) return res.send("wrong password");

  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET || "SecretKey");
  res.cookie("token", token);
  res.redirect("/");
});

app.get("/post/:id", async (req, res) => {
  const post = await Post.findById(req.params.id).populate("author");
  const comments = await Comment.find({ post: post._id }).populate("user");

  let user = null;
  try {
    if (req.cookies.token) {
      user = jwt.verify(req.cookies.token, process.env.JWT_SECRET || "SecretKey");
    }
  } catch { }

  res.render("post", { post, comments, user });
});

app.post("/comment/:postId", isLoggedIn, async (req, res) => {
  await Comment.create({
    content: req.body.content,
    user: req.user.id,
    post: req.params.postId
  });
  res.redirect("/post/" + req.params.postId);
});

app.post("/comment/delete/:id", isLoggedIn, async (req, res) => {
  const c = await Comment.findById(req.params.id);
  if (c.user.toString() !== req.user.id) return res.send("Not allowed");

  const postId = c.post;
  await Comment.findByIdAndDelete(req.params.id);

  res.redirect("/post/" + postId);
});

app.get("/edit/:id", isLoggedIn, async (req, res) => {
  const post = await Post.findById(req.params.id);

  if (post.author.toString() !== req.user.id) {
    return res.send("not allowed");
  }

  res.render("edit-post", { post });
});

app.post("/edit/:id", isLoggedIn, upload.single("image"), async (req, res) => {
  const updateData = {
    title: req.body.title,
    content: req.body.content
  };
  
  if (req.file) {
    updateData.image = req.file.path;
  }

  await Post.findByIdAndUpdate(req.params.id, updateData);

  res.redirect("/post/" + req.params.id);
});

app.post("/delete/:id", isLoggedIn, async (req, res) => {
  const post = await Post.findById(req.params.id);

  if (post.author.toString() !== req.user.id) {
    return res.send("Not allowed");
  }

  await Post.findByIdAndDelete(req.params.id);
  res.redirect("/");
});
app.get("/profile", isLoggedIn, async (req, res) => {
  const posts = await Post.find({ author: req.user.id });
  res.render("profile", { posts });
});

app.post("/logout", (req, res) => {
  res.clearCookie("token");
  res.redirect("/");
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`http://localhost:${PORT}`);
});