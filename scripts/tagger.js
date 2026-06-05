#!/usr/bin/env node

import { runClassify, runRename, runClassifyAndRename } from "../lib/core.js";

const emit = ({ msg }) => process.stdout.write(msg + "\n");

const args = process.argv.slice(2);
const fn = args.includes("--rename") ? runRename
         : args.includes("--all")    ? runClassifyAndRename
         :                             runClassify;

fn(emit).catch((err) => {
  console.error("Fatal error:", err.message);
  process.exit(1);
});
