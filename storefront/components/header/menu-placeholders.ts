/**
 * How many entries stand for the menu's top categories while it is read (their count is unknown,
 * D-113). Its own module: a `"use client"` file's exports reach server code as references, not
 * values, so the menu and the pair page both read it from here.
 */
export const MENU_PLACEHOLDERS = 5;
