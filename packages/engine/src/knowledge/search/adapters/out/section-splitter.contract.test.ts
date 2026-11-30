import { inMemorySectionSplitter } from "./in-memory-section-splitter";
import { langchainSectionSplitter } from "./langchain-section-splitter";
import { sectionSplitterContract } from "./section-splitter.contract";

sectionSplitterContract("in memory", inMemorySectionSplitter);

sectionSplitterContract("over langchain", langchainSectionSplitter);
